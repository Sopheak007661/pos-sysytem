<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\Shop;
use App\Models\TelegramReportLog;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Throwable;

class TelegramDailyReportService
{
    public const TIMEZONE = 'Asia/Phnom_Penh';

    /** @return array<string, mixed> */
    public function buildSummary(Shop $shop, ?string $reportDate = null): array
    {
        $date = $reportDate ?: now(self::TIMEZONE)->toDateString();
        [$startUtc, $endUtc] = app(CafeTime::class)->utcBoundsForDate($date);
        $exchangeRate = (float) ($shop->exchange_rate ?? 4000.0);

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop, $date, $startUtc, $endUtc, $exchangeRate): array {
            $ordersQuery = CafeOrder::query()
                ->where('created_at', '>=', $startUtc)
                ->where('created_at', '<', $endUtc);

            $totals = (clone $ordersQuery)
                ->selectRaw("
                    count(*) as order_count,
                    coalesce(sum(total), 0) as sales_usd,
                    coalesce(sum(case when payment_method = 'Cash' then total else 0 end), 0) as cash_usd,
                    coalesce(sum(case when payment_method = 'QR payment' then total else 0 end), 0) as khqr_usd,
                    coalesce(sum(case when payment_method = 'Card' then total else 0 end), 0) as card_usd
                ")
                ->first();

            $voids = CafeOrder::onlyTrashed()
                ->where('created_at', '>=', $startUtc)
                ->where('created_at', '<', $endUtc)
                ->selectRaw('count(*) as void_count, coalesce(sum(total), 0) as void_usd')
                ->first();

            $topProducts = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->where('orders.shop_id', $shop->id)
                ->whereNull('orders.deleted_at')
                ->where('orders.created_at', '>=', $startUtc)
                ->where('orders.created_at', '<', $endUtc)
                ->selectRaw('order_items.name, sum(order_items.quantity) as qty, sum(order_items.price * order_items.quantity) as revenue')
                ->groupBy('order_items.name')
                ->orderByDesc('qty')
                ->limit(3)
                ->get()
                ->map(fn ($row): array => [
                    'name' => (string) $row->name,
                    'quantity' => (int) $row->qty,
                    'revenueUsd' => round((float) $row->revenue, 2),
                ])
                ->values()
                ->all();

            $salesUsd = round((float) ($totals->sales_usd ?? 0), 2);
            $salesKhr = (int) round($salesUsd * $exchangeRate);

            return [
                'date' => $date,
                'shopId' => (int) $shop->id,
                'shopName' => $shop->name,
                'exchangeRate' => $exchangeRate,
                'orderCount' => (int) ($totals->order_count ?? 0),
                'totalSalesUsd' => $salesUsd,
                'totalSalesKhr' => $salesKhr,
                'cashSalesUsd' => round((float) ($totals->cash_usd ?? 0), 2),
                'khqrSalesUsd' => round((float) ($totals->khqr_usd ?? 0), 2),
                'cardSalesUsd' => round((float) ($totals->card_usd ?? 0), 2),
                'voidCount' => (int) ($voids->void_count ?? 0),
                'voidAmountUsd' => round((float) ($voids->void_usd ?? 0), 2),
                'topProducts' => $topProducts,
            ];
        });
    }

    public function formatMessage(array $summary): string
    {
        $lines = [
            "Daily Sales Report",
            "Shop: {$summary['shopName']}",
            "Date: {$summary['date']} (ICT)",
            '------------------------',
            'Orders: '.$summary['orderCount'],
            'Total Sales: $'.number_format($summary['totalSalesUsd'], 2).' / '.number_format($summary['totalSalesKhr']).' KHR',
            'Cash: $'.number_format($summary['cashSalesUsd'], 2),
            'KHQR: $'.number_format($summary['khqrSalesUsd'], 2),
        ];

        if (($summary['cardSalesUsd'] ?? 0) > 0) {
            $lines[] = 'Card: $'.number_format($summary['cardSalesUsd'], 2);
        }

        $lines[] = 'Voids/Refunds: '.$summary['voidCount'].' ($'.number_format($summary['voidAmountUsd'], 2).')';
        $lines[] = '------------------------';
        $lines[] = 'Top 3 Products:';

        if (empty($summary['topProducts'])) {
            $lines[] = '- No sales recorded';
        } else {
            foreach ($summary['topProducts'] as $idx => $item) {
                $rank = $idx + 1;
                $lines[] = "{$rank}. {$item['name']} ({$item['quantity']} sold - $".number_format($item['revenueUsd'], 2).')';
            }
        }

        return implode("\n", $lines);
    }

    public function sendForShop(Shop $shop, ?string $reportDate = null): TelegramReportLog
    {
        $date = $reportDate ?: now(self::TIMEZONE)->toDateString();
        $summary = $this->buildSummary($shop, $date);
        $message = $this->formatMessage($summary);
        $chatId = trim((string) $shop->telegram_chat_id);
        $botToken = trim((string) ($shop->decryptedTelegramBotToken() ?? ''));
        if ($botToken === '') {
            $platformStored = DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value');
            if (filled($platformStored)) {
                try {
                    $botToken = trim((string) \Illuminate\Support\Facades\Crypt::decryptString((string) $platformStored));
                } catch (Throwable) {
                    $botToken = '';
                }
            }
        }
        if ($botToken === '') {
            $botToken = trim((string) env('TELEGRAM_BOT_TOKEN', ''));
        }

        if (! $shop->telegram_bot_enabled) {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'Telegram bot has not been enabled by Super Admin for this shop.',
                'payload_summary' => $summary,
                'sent_at' => now(),
            ]);
        }

        if ($chatId === '') {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'Shop has no telegram_chat_id configured.',
                'payload_summary' => $summary,
                'sent_at' => now(),
            ]);
        }

        if ($botToken === '') {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => 'No Telegram bot token configured by Super Admin or server env.',
                'payload_summary' => $summary,
                'sent_at' => now(),
            ]);
        }

        try {
            $response = Http::timeout(10)->post("https://api.telegram.org/bot{$botToken}/sendMessage", [
                'chat_id' => $chatId,
                'text' => $message,
            ]);

            if ($response->successful() && ($response->json('ok') === true)) {
                return TelegramReportLog::query()->create([
                    'shop_id' => $shop->id,
                    'report_date' => $date,
                    'status' => 'sent',
                    'error' => null,
                    'payload_summary' => $summary,
                    'sent_at' => now(),
                ]);
            }

            $errorMessage = mb_substr((string) ($response->json('description') ?: $response->body()), 0, 500);

            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => $errorMessage !== '' ? $errorMessage : 'Telegram API returned HTTP '.$response->status(),
                'payload_summary' => $summary,
                'sent_at' => now(),
            ]);
        } catch (Throwable $e) {
            return TelegramReportLog::query()->create([
                'shop_id' => $shop->id,
                'report_date' => $date,
                'status' => 'failed',
                'error' => mb_substr($e->getMessage(), 0, 500),
                'payload_summary' => $summary,
                'sent_at' => now(),
            ]);
        }
    }
}
