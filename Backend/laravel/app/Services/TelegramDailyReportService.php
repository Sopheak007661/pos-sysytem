<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\Shop;
use App\Models\TelegramReportLog;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

class TelegramDailyReportService
{
    public const TIMEZONE = 'Asia/Phnom_Penh';

    public const DEFAULT_LANGUAGE = 'km';

    public static function resolveLanguage(?\Illuminate\Http\Request $request = null, ?string $explicit = null): string
    {
        $candidates = [
            $explicit,
            $request?->input('language'),
            $request?->query('language'),
            $request?->header('X-App-Language'),
        ];

        foreach ($candidates as $candidate) {
            $norm = strtolower(trim((string) ($candidate ?? '')));
            if ($norm === 'km' || $norm === 'en') {
                return $norm;
            }
        }

        try {
            $stored = strtolower(trim((string) (DB::table('settings')->where('key', 'appLanguage')->value('value') ?? '')));
            if ($stored === 'km' || $stored === 'en') {
                return $stored;
            }
        } catch (Throwable) {
            // Fall through to default language if settings table is unavailable.
        }

        return self::DEFAULT_LANGUAGE;
    }

    public static function rememberLanguage(string $language): void
    {
        $norm = strtolower(trim($language));
        if ($norm !== 'km' && $norm !== 'en') {
            return;
        }
        try {
            DB::table('settings')->updateOrInsert(
                ['key' => 'appLanguage'],
                ['value' => $norm, 'updated_at' => now(), 'created_at' => now()],
            );
        } catch (Throwable) {
            // Non-fatal preference persistence failure.
        }
    }

    /** @return array<string, mixed> */
    public function buildSummary(Shop $shop, ?string $reportDate = null, ?string $endDate = null, ?string $language = null): array
    {
        $lang = self::resolveLanguage(null, $language);
        $startDate = $reportDate ?: now(self::TIMEZONE)->toDateString();
        $finalDate = $endDate ?: $startDate;
        if ($startDate > $finalDate) {
            [$startDate, $finalDate] = [$finalDate, $startDate];
        }
        $isRange = $startDate !== $finalDate;
        $periodLabel = $isRange ? "{$startDate} to {$finalDate}" : $startDate;

        [$startUtc, $endUtc] = $isRange
            ? app(CafeTime::class)->utcBoundsForDateRange($startDate, $finalDate)
            : app(CafeTime::class)->utcBoundsForDate($startDate);

        $exchangeRate = (float) ($shop->exchange_rate ?? 4000.0);

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop, $startDate, $finalDate, $isRange, $periodLabel, $startUtc, $endUtc, $exchangeRate, $lang): array {
            $ordersQuery = CafeOrder::query()
                ->where('created_at', '>=', $startUtc)
                ->where('created_at', '<', $endUtc);

            $totals = (clone $ordersQuery)
                ->selectRaw("
                    count(*) as order_count,
                    coalesce(sum(subtotal), 0) as subtotal_usd,
                    coalesce(sum(tax), 0) as tax_usd,
                    coalesce(sum(loyalty_discount), 0) as discount_usd,
                    coalesce(sum(total), 0) as sales_usd,
                    coalesce(sum(case when payment_method = 'Cash' then total else 0 end), 0) as cash_usd,
                    coalesce(sum(case when payment_method = 'Cash' then 1 else 0 end), 0) as cash_count,
                    coalesce(sum(case when payment_method = 'QR payment' then total else 0 end), 0) as khqr_usd,
                    coalesce(sum(case when payment_method = 'QR payment' then 1 else 0 end), 0) as khqr_count,
                    coalesce(sum(case when payment_method = 'Card' then total else 0 end), 0) as card_usd,
                    coalesce(sum(case when payment_method = 'Card' then 1 else 0 end), 0) as card_count,
                    coalesce(sum(case when payment_method not in ('Cash', 'QR payment', 'Card') or payment_method is null then total else 0 end), 0) as other_usd,
                    coalesce(sum(case when payment_method not in ('Cash', 'QR payment', 'Card') or payment_method is null then 1 else 0 end), 0) as other_count
                ")
                ->first();

            $voidsQuery = CafeOrder::onlyTrashed()
                ->where('created_at', '>=', $startUtc)
                ->where('created_at', '<', $endUtc);

            $voids = (clone $voidsQuery)
                ->selectRaw('count(*) as void_count, coalesce(sum(total), 0) as void_usd')
                ->first();

            $voidedOrders = (clone $voidsQuery)
                ->orderBy('created_at')
                ->limit(100)
                ->get()
                ->map(function (CafeOrder $order) use ($isRange): array {
                    $local = $order->created_at?->setTimezone(self::TIMEZONE);

                    return [
                        'invoice' => (string) $order->invoice,
                        'time' => $local ? $local->format($isRange ? 'm-d H:i' : 'H:i') : '-',
                        'customer' => trim((string) $order->customer_name) ?: 'Walk-in',
                        'reason' => trim((string) $order->void_reason) ?: 'Voided',
                        'total' => round((float) $order->total, 2),
                    ];
                })
                ->values()
                ->all();

            $topProducts = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->where('orders.shop_id', $shop->id)
                ->whereNull('orders.deleted_at')
                ->where('orders.created_at', '>=', $startUtc)
                ->where('orders.created_at', '<', $endUtc)
                ->selectRaw('order_items.name, sum(order_items.quantity) as qty, sum(order_items.price * order_items.quantity) as revenue')
                ->groupBy('order_items.name')
                ->orderByDesc('qty')
                ->orderByDesc('revenue')
                ->limit(10)
                ->get()
                ->map(fn ($row): array => [
                    'name' => (string) $row->name,
                    'quantity' => (int) $row->qty,
                    'revenueUsd' => round((float) $row->revenue, 2),
                ])
                ->values()
                ->all();

            $orderModels = (clone $ordersQuery)
                ->with('items')
                ->orderBy('created_at')
                ->limit(500)
                ->get();

            $hourlyTotals = [];
            for ($h = 0; $h < 24; $h++) {
                $hourlyTotals[$h] = ['orders' => 0, 'salesUsd' => 0.0];
            }
            $dailyTotals = [];
            $cashierTotals = [];

            $orders = $orderModels->map(function (CafeOrder $order) use ($isRange, &$hourlyTotals, &$dailyTotals, &$cashierTotals): array {
                $local = $order->created_at?->setTimezone(self::TIMEZONE);
                $hour = $local ? (int) $local->format('G') : 0;
                $dayKey = $local ? $local->format('Y-m-d') : '';
                $orderTotal = round((float) $order->total, 2);

                $hourlyTotals[$hour]['orders']++;
                $hourlyTotals[$hour]['salesUsd'] = round($hourlyTotals[$hour]['salesUsd'] + $orderTotal, 2);

                if ($dayKey !== '') {
                    $dailyTotals[$dayKey] ??= ['orders' => 0, 'salesUsd' => 0.0];
                    $dailyTotals[$dayKey]['orders']++;
                    $dailyTotals[$dayKey]['salesUsd'] = round($dailyTotals[$dayKey]['salesUsd'] + $orderTotal, 2);
                }

                $cashier = trim((string) $order->cashier_name) ?: ($order->source === 'online' ? 'Online Order' : 'Staff');
                $cashierTotals[$cashier] ??= ['name' => $cashier, 'orders' => 0, 'salesUsd' => 0.0];
                $cashierTotals[$cashier]['orders']++;
                $cashierTotals[$cashier]['salesUsd'] = round($cashierTotals[$cashier]['salesUsd'] + $orderTotal, 2);

                $itemSummaryParts = [];
                foreach ($order->items as $item) {
                    $itemSummaryParts[] = "{$item->quantity}x {$item->name}";
                }

                $rawPay = (string) ($order->payment_method ?? '');
                $paymentLabel = match ($rawPay) {
                    'QR payment' => 'KHQR',
                    'Cash' => 'Cash',
                    'Card' => 'Card',
                    default => $rawPay !== '' ? $rawPay : 'Other',
                };

                return [
                    'invoice' => (string) $order->invoice,
                    'time' => $local ? $local->format($isRange ? 'm-d H:i' : 'H:i') : '-',
                    'customer' => trim((string) $order->customer_name) ?: 'Walk-in',
                    'itemsSummary' => implode(', ', $itemSummaryParts),
                    'paymentMethod' => $rawPay,
                    'paymentLabel' => $paymentLabel,
                    'orderType' => (string) ($order->order_type ?? 'counter'),
                    'status' => trim((string) $order->status) ?: 'Complete',
                    'subtotal' => round((float) $order->subtotal, 2),
                    'tax' => round((float) $order->tax, 2),
                    'discount' => round((float) $order->loyalty_discount, 2),
                    'total' => $orderTotal,
                ];
            })->values()->all();

            // Pick clean operating hour window (06..22 expanded automatically if orders exist earlier/later).
            $minHour = 6;
            $maxHour = 22;
            foreach ($hourlyTotals as $h => $bucket) {
                if ($bucket['orders'] > 0) {
                    $minHour = min($minHour, $h);
                    $maxHour = max($maxHour, $h);
                }
            }
            $hourlySales = [];
            for ($h = $minHour; $h <= $maxHour; $h++) {
                $hourlySales[] = [
                    'hour' => $h,
                    'label' => sprintf('%02d:00', $h),
                    'orders' => $hourlyTotals[$h]['orders'],
                    'salesUsd' => $hourlyTotals[$h]['salesUsd'],
                ];
            }

            // Build daily trend series for multi-day ranges (up to 31 calendar days).
            $dailySales = [];
            if ($isRange) {
                $cursor = CarbonImmutable::createFromFormat('!Y-m-d', $startDate, self::TIMEZONE);
                $limit = CarbonImmutable::createFromFormat('!Y-m-d', $finalDate, self::TIMEZONE);
                $guard = 0;
                while ($cursor->lte($limit) && $guard < 31) {
                    $key = $cursor->toDateString();
                    $dailySales[] = [
                        'date' => $key,
                        'label' => $cursor->format('m/d'),
                        'orders' => $dailyTotals[$key]['orders'] ?? 0,
                        'salesUsd' => $dailyTotals[$key]['salesUsd'] ?? 0.0,
                    ];
                    $cursor = $cursor->addDay();
                    $guard++;
                }
            }

            $cashierBreakdown = array_values($cashierTotals);
            usort($cashierBreakdown, fn (array $a, array $b): int => $b['salesUsd'] <=> $a['salesUsd']);

            $salesUsd = round((float) ($totals->sales_usd ?? 0), 2);
            $salesKhr = (int) round($salesUsd * $exchangeRate);
            $orderCount = (int) ($totals->order_count ?? 0);
            $avgOrderUsd = $orderCount > 0 ? round($salesUsd / $orderCount, 2) : 0.0;

            $cashUsd = round((float) ($totals->cash_usd ?? 0), 2);
            $khqrUsd = round((float) ($totals->khqr_usd ?? 0), 2);
            $cardUsd = round((float) ($totals->card_usd ?? 0), 2);
            $otherUsd = round((float) ($totals->other_usd ?? 0), 2);
            $voidCount = (int) ($voids->void_count ?? 0);
            $voidUsd = round((float) ($voids->void_usd ?? 0), 2);

            $share = fn (float $amt): float => $salesUsd > 0 ? round(($amt / $salesUsd) * 100, 1) : 0.0;

            $paymentBreakdown = [
                ['key' => 'Cash', 'label' => 'Cash', 'amountUsd' => $cashUsd, 'count' => (int) ($totals->cash_count ?? 0), 'sharePct' => $share($cashUsd)],
                ['key' => 'KHQR', 'label' => 'KHQR', 'amountUsd' => $khqrUsd, 'count' => (int) ($totals->khqr_count ?? 0), 'sharePct' => $share($khqrUsd)],
                ['key' => 'Card', 'label' => 'Card', 'amountUsd' => $cardUsd, 'count' => (int) ($totals->card_count ?? 0), 'sharePct' => $share($cardUsd)],
                ['key' => 'Other', 'label' => 'Other', 'amountUsd' => $otherUsd, 'count' => (int) ($totals->other_count ?? 0), 'sharePct' => $share($otherUsd)],
            ];

            $insights = $this->buildInsights(
                $orderCount,
                $salesUsd,
                $avgOrderUsd,
                $voidCount,
                $voidUsd,
                $isRange ? $dailySales : $hourlySales,
                $paymentBreakdown,
                $topProducts,
                $lang,
            );

            $slugPart = strtoupper(Str::slug((string) ($shop->slug ?: 'SHOP'), ''));
            $reportRef = ($slugPart !== '' ? substr($slugPart, 0, 6) : 'SHOP').'-'.str_replace('-', '', $startDate);

            return [
                'language' => $lang,
                'date' => $startDate,
                'startDate' => $startDate,
                'endDate' => $finalDate,
                'isRange' => $isRange,
                'periodLabel' => $periodLabel,
                'reportRef' => $reportRef,
                'generatedAtIct' => now(self::TIMEZONE)->format('Y-m-d H:i'),
                'shopId' => (int) $shop->id,
                'shopSlug' => (string) ($shop->slug ?? ''),
                'shopName' => $shop->name,
                'exchangeRate' => $exchangeRate,
                'orderCount' => $orderCount,
                'avgOrderUsd' => $avgOrderUsd,
                'subtotalUsd' => round((float) ($totals->subtotal_usd ?? 0), 2),
                'taxTotalUsd' => round((float) ($totals->tax_usd ?? 0), 2),
                'discountTotalUsd' => round((float) ($totals->discount_usd ?? 0), 2),
                'totalSalesUsd' => $salesUsd,
                'totalSalesKhr' => $salesKhr,
                'cashSalesUsd' => $cashUsd,
                'khqrSalesUsd' => $khqrUsd,
                'cardSalesUsd' => $cardUsd,
                'otherSalesUsd' => $otherUsd,
                'voidCount' => $voidCount,
                'voidAmountUsd' => $voidUsd,
                'paymentBreakdown' => $paymentBreakdown,
                'hourlySales' => $hourlySales,
                'dailySales' => $dailySales,
                'topProducts' => $topProducts,
                'cashierBreakdown' => $cashierBreakdown,
                'orders' => $orders,
                'voidedOrders' => $voidedOrders,
                'insights' => $insights,
            ];
        });
    }

    /**
     * @param  array<int, array<string, mixed>>  $series
     * @param  array<int, array<string, mixed>>  $payments
     * @param  array<int, array<string, mixed>>  $topProducts
     * @return array<int, string>
     */
    private function buildInsights(
        int $orderCount,
        float $salesUsd,
        float $avgOrderUsd,
        int $voidCount,
        float $voidUsd,
        array $series,
        array $payments,
        array $topProducts,
        string $language = 'km',
    ): array {
        $isKm = $language === 'km';
        if ($orderCount === 0 && $voidCount === 0) {
            return [$isKm ? 'មិនមានការលក់ ឬការលុបកត់ត្រាក្នុងអំឡុងពេលនេះទេ។' : 'No sales or voids recorded during this period.'];
        }

        $insights = [];
        $peak = null;
        foreach ($series as $point) {
            if ((float) ($point['salesUsd'] ?? 0) > (float) ($peak['salesUsd'] ?? 0)) {
                $peak = $point;
            }
        }
        if ($peak !== null && (float) $peak['salesUsd'] > 0) {
            $peakAmt = number_format((float) $peak['salesUsd'], 2);
            $insights[] = $isKm
                ? "ការលក់ខ្ពស់បំផុតនៅ {$peak['label']} ចំនួន \${$peakAmt} ({$peak['orders']} ការបញ្ជាទិញ)។"
                : "Peak sales occurred at {$peak['label']} with \${$peakAmt} ({$peak['orders']} order(s)).";
        }

        usort($payments, fn (array $a, array $b): int => ($b['amountUsd'] ?? 0) <=> ($a['amountUsd'] ?? 0));
        if (! empty($payments[0]) && (float) ($payments[0]['amountUsd'] ?? 0) > 0) {
            $topPay = $payments[0];
            $payPct = number_format((float) $topPay['sharePct'], 1);
            $payAmt = number_format((float) $topPay['amountUsd'], 2);
            $payLabel = $isKm ? match ((string) ($topPay['key'] ?? '')) {
                'Cash' => 'សាច់ប្រាក់',
                'KHQR' => 'KHQR',
                'Card' => 'កាត',
                default => 'ផ្សេងៗ',
            } : (string) $topPay['label'];
            $insights[] = $isKm
                ? "វិធីទូទាត់ចម្បង៖ {$payLabel} ({$payPct}% — \${$payAmt})។"
                : "Leading payment method: {$payLabel} at {$payPct}% (\${$payAmt}).";
        }

        if (! empty($topProducts[0])) {
            $best = $topProducts[0];
            $bestRev = number_format((float) $best['revenueUsd'], 2);
            $insights[] = $isKm
                ? "ទំនិញលក់ដាច់បំផុត៖ {$best['name']} (លក់បាន {$best['quantity']}, \${$bestRev})។"
                : "Best-selling product: {$best['name']} ({$best['quantity']} sold, \${$bestRev}).";
        }

        $avgFmt = number_format($avgOrderUsd, 2);
        $insights[] = $isKm
            ? "តម្លៃមធ្យមក្នុងមួយវិក្កយបត្រ \${$avgFmt} លើ {$orderCount} ការបញ្ជាទិញ។"
            : "Average ticket size is \${$avgFmt} across {$orderCount} completed order(s).";

        $totalAttempts = $orderCount + $voidCount;
        $voidRate = $totalAttempts > 0 ? round(($voidCount / $totalAttempts) * 100, 1) : 0.0;
        $voidAmt = number_format($voidUsd, 2);
        if ($isKm) {
            $insights[] = $voidCount > 0
                ? "អត្រាលុប/សងប្រាក់វិញ៖ {$voidRate}% ({$voidCount} ការបញ្ជាទិញ, \${$voidAmt})។"
                : 'មិនមានការលុប ឬសងប្រាក់វិញក្នុងអំឡុងពេលនេះទេ (0.0%)។';
        } else {
            $insights[] = $voidCount > 0
                ? "Void/refund rate: {$voidRate}% ({$voidCount} order(s), \${$voidAmt} voided)."
                : 'Zero voids or refunds recorded in this period (0.0%).';
        }

        return $insights;
    }

    /** @param array<string, mixed> $summary */
    public function formatMessage(array $summary, ?string $language = null): string
    {
        $lang = self::resolveLanguage(null, $language ?? (is_string($summary['language'] ?? null) ? $summary['language'] : null));
        $isKm = $lang === 'km';
        $isRange = (bool) ($summary['isRange'] ?? false);
        $start = (string) ($summary['startDate'] ?? $summary['date'] ?? '');
        $end = (string) ($summary['endDate'] ?? $start);

        if ($isKm) {
            $title = $isRange ? 'របាយការណ៍លក់សរុប (ភ្ជាប់ឯកសារ PDF)' : 'របាយការណ៍លក់ប្រចាំថ្ងៃ (ភ្ជាប់ឯកសារ PDF)';
            $period = $isRange ? "{$start} ដល់ {$end}" : $start;

            $lines = [
                $title,
                "ហាង: {$summary['shopName']}",
                "កាលបរិច្ឆេទ: {$period} (ICT)",
                '------------------------',
                'ចំនួនការបញ្ជាទិញ: '.$summary['orderCount'],
                'លក់សរុប: $'.number_format($summary['totalSalesUsd'], 2).' / '.number_format($summary['totalSalesKhr']).' រៀល',
                'សាច់ប្រាក់: $'.number_format($summary['cashSalesUsd'], 2),
                'KHQR: $'.number_format($summary['khqrSalesUsd'], 2),
            ];

            if (($summary['cardSalesUsd'] ?? 0) > 0) {
                $lines[] = 'កាត: $'.number_format($summary['cardSalesUsd'], 2);
            }
            if (($summary['otherSalesUsd'] ?? 0) > 0) {
                $lines[] = 'ផ្សេងៗ: $'.number_format($summary['otherSalesUsd'], 2);
            }

            $lines[] = 'លុប/សងប្រាក់វិញ: '.$summary['voidCount'].' ($'.number_format($summary['voidAmountUsd'], 2).')';
            $lines[] = '------------------------';
            $lines[] = 'ទំនិញលក់ដាច់បំផុត 3 មុខ:';

            if (empty($summary['topProducts'])) {
                $lines[] = '- មិនមានការលក់កត់ត្រាទេ';
            } else {
                foreach (array_slice($summary['topProducts'], 0, 3) as $idx => $item) {
                    $rank = $idx + 1;
                    $lines[] = "{$rank}. {$item['name']} (លក់បាន {$item['quantity']} - $".number_format($item['revenueUsd'], 2).')';
                }
            }

            $lines[] = '------------------------';
            $lines[] = 'តារាងលម្អិត ក្រាហ្វវិភាគ និងការសង្ខេបមាននៅក្នុងឯកសារ PDF ភ្ជាប់។';

            return mb_substr(implode("\n", $lines), 0, 1020);
        }

        $title = $isRange ? 'Sales Performance Report (PDF Attached)' : 'Daily Sales Report (PDF Attached)';
        $period = (string) ($summary['periodLabel'] ?? $summary['date'] ?? '');

        $lines = [
            $title,
            "Shop: {$summary['shopName']}",
            "Date: {$period} (ICT)",
            '------------------------',
            'Orders: '.$summary['orderCount'],
            'Total Sales: $'.number_format($summary['totalSalesUsd'], 2).' / '.number_format($summary['totalSalesKhr']).' KHR',
            'Cash: $'.number_format($summary['cashSalesUsd'], 2),
            'KHQR: $'.number_format($summary['khqrSalesUsd'], 2),
        ];

        if (($summary['cardSalesUsd'] ?? 0) > 0) {
            $lines[] = 'Card: $'.number_format($summary['cardSalesUsd'], 2);
        }
        if (($summary['otherSalesUsd'] ?? 0) > 0) {
            $lines[] = 'Other: $'.number_format($summary['otherSalesUsd'], 2);
        }

        $lines[] = 'Voids/Refunds: '.$summary['voidCount'].' ($'.number_format($summary['voidAmountUsd'], 2).')';
        $lines[] = '------------------------';
        $lines[] = 'Top 3 Products:';

        if (empty($summary['topProducts'])) {
            $lines[] = '- No sales recorded';
        } else {
            foreach (array_slice($summary['topProducts'], 0, 3) as $idx => $item) {
                $rank = $idx + 1;
                $lines[] = "{$rank}. {$item['name']} ({$item['quantity']} sold - $".number_format($item['revenueUsd'], 2).')';
            }
        }

        $lines[] = '------------------------';
        $lines[] = 'Full table, analytics graphs & insights are inside the attached PDF.';

        return mb_substr(implode("\n", $lines), 0, 1020);
    }

    /** @param array<string, mixed> $summary */
    public function buildPdf(array $summary): string
    {
        return app(TelegramReportPdfGenerator::class)->generateSalesReport($summary);
    }

    /** @param array<string, mixed> $summary */
    public function pdfFilename(array $summary): string
    {
        $slug = Str::slug((string) ($summary['shopSlug'] ?: $summary['shopName'] ?: 'shop'));
        $start = (string) ($summary['startDate'] ?? $summary['date'] ?? now(self::TIMEZONE)->toDateString());
        $end = (string) ($summary['endDate'] ?? $start);
        $datePart = $start === $end ? $start : "{$start}_to_{$end}";

        return "sales-report-{$slug}-{$datePart}.pdf";
    }

    public function sendForShop(Shop $shop, ?string $reportDate = null, ?string $endDate = null, ?string $language = null): TelegramReportLog
    {
        $lang = self::resolveLanguage(null, $language);
        $date = $reportDate ?: now(self::TIMEZONE)->toDateString();
        $summary = $this->buildSummary($shop, $date, $endDate, $lang);
        $caption = $this->formatMessage($summary, $lang);
        $chatId = trim((string) $shop->telegram_chat_id);
        $botToken = $this->resolveBotToken($shop);

        // Store compact summary inside telegram_report_logs JSON so logs stay lightweight.
        $logSummary = [
            'language' => $lang,
            'date' => $summary['date'],
            'startDate' => $summary['startDate'],
            'endDate' => $summary['endDate'],
            'shopId' => $summary['shopId'],
            'shopName' => $summary['shopName'],
            'exchangeRate' => $summary['exchangeRate'],
            'orderCount' => $summary['orderCount'],
            'totalSalesUsd' => $summary['totalSalesUsd'],
            'totalSalesKhr' => $summary['totalSalesKhr'],
            'cashSalesUsd' => $summary['cashSalesUsd'],
            'khqrSalesUsd' => $summary['khqrSalesUsd'],
            'cardSalesUsd' => $summary['cardSalesUsd'],
            'voidCount' => $summary['voidCount'],
            'voidAmountUsd' => $summary['voidAmountUsd'],
            'topProducts' => array_slice($summary['topProducts'], 0, 5),
            'format' => 'pdf',
        ];

        if (! $shop->isPro()) {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'Telegram daily reports require the Pro plan.',
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        }

        if (! $shop->telegram_bot_enabled) {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'Telegram bot has not been enabled by Super Admin for this shop.',
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        }

        if ($chatId === '') {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'Shop has no telegram_chat_id configured.',
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        }

        if ($botToken === '') {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'No Telegram bot token configured by Super Admin or server env.',
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        }

        try {
            $pdfBytes = $this->buildPdf($summary);
            $filename = $this->pdfFilename($summary);

            $result = app(TelegramMessenger::class)->sendDocument(
                $chatId,
                $pdfBytes,
                $filename,
                $caption,
                $shop,
                $botToken,
            );

            if ($result['sent']) {
                return TelegramReportLog::query()->create([
                    'shop_id' => $shop->id,
                    'report_date' => $date,
                    'status' => 'sent',
                    'error' => null,
                    'payload_summary' => $logSummary,
                    'sent_at' => now(),
                ]);
            }

            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => mb_substr((string) ($result['error'] ?? 'Failed to send PDF report to Telegram.'), 0, 500),
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        } catch (Throwable $e) {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => mb_substr($e->getMessage(), 0, 500),
                'payload_summary' => $logSummary,
                'sent_at' => now(),
            ]);
        }
    }

    private function resolveBotToken(Shop $shop): string
    {
        $botToken = trim((string) ($shop->decryptedTelegramBotToken() ?? ''));
        if ($botToken === '') {
            $platformStored = DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value');
            if (filled($platformStored)) {
                try {
                    $botToken = trim((string) Crypt::decryptString((string) $platformStored));
                } catch (Throwable) {
                    $botToken = '';
                }
            }
        }
        if ($botToken === '') {
            $botToken = trim((string) config('services.telegram.bot_token', ''));
        }

        return $botToken;
    }
}
