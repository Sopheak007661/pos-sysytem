<?php

namespace App\Services;

class TelegramReportPdfGenerator
{
    private const PAGE_W = 595.28; // A4 width in pt

    private const PAGE_H = 841.89; // A4 height in pt

    private const MARGIN_X = 34.0;

    private const CONTENT_W = 527.28; // PAGE_W - 2 * MARGIN_X

    private const FOOTER_Y = 816.0; // top-down Y for footer baseline

    private const BODY_BOTTOM = 792.0; // safe bottom edge before page break

    // Brand palette (RGB 0..1)
    private const C_DARK = [0.043, 0.369, 0.235]; // #0B5E3C

    private const C_GREEN = [0.000, 0.600, 0.267]; // #009944

    private const C_MINT = [0.925, 0.969, 0.945]; // #ECF7F1

    private const C_MINT_BORDER = [0.761, 0.863, 0.808]; // #C2DCCE

    private const C_INK = [0.078, 0.137, 0.110]; // #14231C

    private const C_MUTED = [0.353, 0.427, 0.388]; // #5A6D63

    private const C_BORDER = [0.855, 0.894, 0.871]; // #DAE4DE

    private const C_ZEBRA = [0.969, 0.984, 0.976]; // #F7FBF9

    private const C_CARD_BG = [0.988, 0.992, 0.990]; // #FCFDFC

    private const C_WHITE = [1.0, 1.0, 1.0];

    private const C_BLUE = [0.122, 0.435, 0.839]; // #1F6FD6 (KHQR)

    private const C_VIOLET = [0.482, 0.294, 0.839]; // #7B4BD6 (Card)

    private const C_AMBER = [0.851, 0.467, 0.024]; // #D97706 (Other/Pending)

    private const C_RED = [0.784, 0.196, 0.196]; // #C83232 (Void/Refund)

    private const C_RED_BG = [0.992, 0.941, 0.941]; // #FDF0F0

    /** @var array<int, string> */
    private array $pages = [];

    private int $currentPage = -1;

    private bool $hasUnicodeFallback = false;

    /**
     * Build a professional multi-page A4 vector PDF report from an enriched summary array.
     *
     * @param  array<string, mixed>  $summary
     */
    public function generateSalesReport(array $summary): string
    {
        $this->pages = [];
        $this->currentPage = -1;
        $this->hasUnicodeFallback = false;

        $this->newPage();
        $y = $this->drawHeaderBanner($summary);
        $y = $this->drawKpiCards($summary, $y + 14);
        $y = $this->drawTrendChartCard($summary, $y + 12);
        $y = $this->drawAnalyticsSplitRow($summary, $y + 12);
        $y = $this->drawTopProductsTable($summary, $y + 12);
        $this->drawInsightsAndCashiers($summary, $y + 12);

        $this->renderOrderRecordsPages($summary);
        $this->renderVoidedOrdersIfAny($summary);

        // Stamp running footer across every page now that total page count is known.
        $totalPages = count($this->pages);
        $shopLabel = $this->pdfText((string) ($summary['shopName'] ?? 'Shop'), 'Shop Report');
        $periodLabel = $this->pdfText((string) ($summary['periodLabel'] ?? $summary['date'] ?? ''));

        for ($i = 0; $i < $totalPages; $i++) {
            $this->currentPage = $i;
            $this->drawStrokeLine(self::MARGIN_X, self::FOOTER_Y - 12, self::PAGE_W - self::MARGIN_X, self::FOOTER_Y - 12, self::C_BORDER, 0.6);
            $leftFooter = "{$shopLabel}  |  {$periodLabel} (ICT)";
            if ($this->hasUnicodeFallback) {
                $leftFooter .= '  |  Non-Latin names shown in Telegram caption';
            }
            $this->drawText(self::MARGIN_X, self::FOOTER_Y, $leftFooter, 7.0, false, self::C_MUTED);
            $this->drawTextRight(self::PAGE_W - self::MARGIN_X, self::FOOTER_Y, 'Page '.($i + 1)." of {$totalPages}", 7.2, true, self::C_MUTED);
        }

        return $this->compilePdfDocument();
    }

    /** @param array<string, mixed> $summary */
    private function drawHeaderBanner(array $summary): float
    {
        $top = 24.0;
        $height = 84.0;
        $x = self::MARGIN_X;
        $w = self::CONTENT_W;

        $this->drawRoundedRect($x, $top, $w, $height, 8.0, self::C_DARK);
        // Subtle diagonal-style accent stripe along top & right edge
        $this->drawRect($x + 12, $top, 64, 3.5, self::C_GREEN);
        $this->drawRoundedRect($x + $w - 178, $top + 12, 162, 60, 6.0, [0.075, 0.435, 0.282]);

        $isRange = (bool) ($summary['isRange'] ?? false);
        $eyebrow = $isRange ? 'SALES & ANALYTICS REPORT  |  DATE RANGE' : 'SALES & ANALYTICS REPORT  |  DAILY SUMMARY';
        $title = $isRange ? 'Sales Performance Report' : 'Daily Sales Report';
        $shopName = $this->pdfText((string) ($summary['shopName'] ?? 'Shop'), 'Shop');
        $period = $this->pdfText((string) ($summary['periodLabel'] ?? $summary['date'] ?? ''));

        $this->drawText($x + 18, $top + 22, $eyebrow, 7.5, true, [0.68, 0.92, 0.78]);
        $this->drawText($x + 18, $top + 46, $title, 20.0, true, self::C_WHITE);
        $this->drawText($x + 18, $top + 66, "{$shopName}   |   {$period} (ICT)", 9.8, false, [0.88, 0.96, 0.91]);

        // Right metadata panel
        $mx = $x + $w - 166;
        $rate = number_format((float) ($summary['exchangeRate'] ?? 4000));
        $gen = $this->pdfText((string) ($summary['generatedAtIct'] ?? ''));
        $ref = $this->pdfText((string) ($summary['reportRef'] ?? 'RPT'));

        $this->drawText($mx, $top + 28, 'REPORT REF:', 6.8, true, [0.68, 0.92, 0.78]);
        $this->drawTextRight($x + $w - 26, $top + 28, $ref, 7.5, true, self::C_WHITE);

        $this->drawText($mx, $top + 45, 'EXCHANGE RATE:', 6.8, true, [0.68, 0.92, 0.78]);
        $this->drawTextRight($x + $w - 26, $top + 45, "1 USD = {$rate} KHR", 7.3, false, self::C_WHITE);

        $this->drawText($mx, $top + 61, 'GENERATED (ICT):', 6.8, true, [0.68, 0.92, 0.78]);
        $this->drawTextRight($x + $w - 26, $top + 61, $gen, 7.1, false, [0.90, 0.96, 0.92]);

        return $top + $height;
    }

    /** @param array<string, mixed> $summary */
    private function drawKpiCards(array $summary, float $top): float
    {
        $gap = 8.0;
        $cols = 5;
        $cardW = (self::CONTENT_W - ($gap * ($cols - 1))) / $cols;
        $cardH = 62.0;

        $totalSales = (float) ($summary['totalSalesUsd'] ?? 0);
        $totalKhr = (int) ($summary['totalSalesKhr'] ?? 0);
        $orderCount = (int) ($summary['orderCount'] ?? 0);
        $avgOrder = (float) ($summary['avgOrderUsd'] ?? 0);
        $cashUsd = (float) ($summary['cashSalesUsd'] ?? 0);
        $khqrUsd = (float) ($summary['khqrSalesUsd'] ?? 0);
        $cardUsd = (float) ($summary['cardSalesUsd'] ?? 0);
        $nonCashUsd = round($khqrUsd + $cardUsd, 2);
        $voidCount = (int) ($summary['voidCount'] ?? 0);
        $voidUsd = (float) ($summary['voidAmountUsd'] ?? 0);

        $cashPct = $totalSales > 0 ? round(($cashUsd / $totalSales) * 100, 1) : 0.0;
        $nonCashPct = $totalSales > 0 ? round(($nonCashUsd / $totalSales) * 100, 1) : 0.0;

        $cards = [
            [
                'label' => 'TOTAL SALES',
                'value' => '$'.number_format($totalSales, 2),
                'sub' => number_format($totalKhr).' KHR',
                'accent' => self::C_GREEN,
            ],
            [
                'label' => 'TOTAL ORDERS',
                'value' => number_format($orderCount),
                'sub' => 'Avg $'.number_format($avgOrder, 2).' / order',
                'accent' => self::C_DARK,
            ],
            [
                'label' => 'CASH SALES',
                'value' => '$'.number_format($cashUsd, 2),
                'sub' => "{$cashPct}% of revenue",
                'accent' => [0.055, 0.545, 0.365],
            ],
            [
                'label' => 'KHQR / CARD',
                'value' => '$'.number_format($nonCashUsd, 2),
                'sub' => "{$nonCashPct}% of revenue",
                'accent' => self::C_BLUE,
            ],
            [
                'label' => 'VOIDS / REFUNDS',
                'value' => number_format($voidCount),
                'sub' => '$'.number_format($voidUsd, 2).' voided',
                'accent' => $voidCount > 0 ? self::C_RED : self::C_MUTED,
            ],
        ];

        foreach ($cards as $i => $card) {
            $cx = self::MARGIN_X + $i * ($cardW + $gap);
            $this->drawRoundedRect($cx, $top, $cardW, $cardH, 5.0, self::C_WHITE, self::C_BORDER, 0.6);
            $this->drawRect($cx + 1, $top, $cardW - 2, 3.0, $card['accent']);
            $this->drawText($cx + 9, $top + 17, $card['label'], 6.6, true, self::C_MUTED);
            $this->drawText($cx + 9, $top + 38, $card['value'], 13.8, true, self::C_INK);
            $this->drawText($cx + 9, $top + 53, $this->truncate($card['sub'], 7.0, false, $cardW - 16), 7.0, false, self::C_MUTED);
        }

        return $top + $cardH;
    }

    /** @param array<string, mixed> $summary */
    private function drawTrendChartCard(array $summary, float $top): float
    {
        $cardH = 158.0;
        $x = self::MARGIN_X;
        $w = self::CONTENT_W;

        $this->drawRoundedRect($x, $top, $w, $cardH, 6.0, self::C_WHITE, self::C_BORDER, 0.6);

        $isRange = (bool) ($summary['isRange'] ?? false);
        $series = $isRange
            ? (array) ($summary['dailySales'] ?? [])
            : (array) ($summary['hourlySales'] ?? []);

        $chartTitle = $isRange ? 'Daily Sales Trend (USD)' : 'Hourly Sales Trend (ICT, USD)';
        $chartSub = $isRange
            ? 'Gross sales per calendar day in selected period'
            : 'Order revenue distribution across operating hours';

        $this->drawText($x + 14, $top + 19, $chartTitle, 10.0, true, self::C_INK);
        $this->drawText($x + 14, $top + 31, $chartSub, 7.2, false, self::C_MUTED);

        // Plot bounds
        $plotX = $x + 48;
        $plotTop = $top + 44;
        $plotW = $w - 64;
        $plotH = 88.0;
        $plotBottom = $plotTop + $plotH;

        $maxVal = 0.0;
        $peakIdx = -1;
        foreach ($series as $idx => $point) {
            $val = (float) ($point['salesUsd'] ?? 0);
            if ($val > $maxVal) {
                $maxVal = $val;
                $peakIdx = $idx;
            }
        }
        $axisMax = $maxVal > 0 ? $this->niceAxisMax($maxVal) : 10.0;

        // Subtle plot background + horizontal gridlines
        $this->drawRect($plotX, $plotTop, $plotW, $plotH, [0.985, 0.992, 0.988]);
        $gridSteps = 4;
        for ($g = 0; $g <= $gridSteps; $g++) {
            $ratio = $g / $gridSteps;
            $gy = $plotBottom - ($ratio * $plotH);
            $val = $axisMax * $ratio;
            $this->drawStrokeLine(
                $plotX,
                $gy,
                $plotX + $plotW,
                $gy,
                $g === 0 ? self::C_MUTED : [0.89, 0.925, 0.905],
                $g === 0 ? 0.7 : 0.45,
            );
            $label = $axisMax >= 100 ? '$'.number_format($val, 0) : '$'.number_format($val, 2);
            $this->drawTextRight($plotX - 6, $gy + 2.5, $label, 6.5, false, self::C_MUTED);
        }

        if ($series !== []) {
            $count = count($series);
            $slotW = $plotW / max(1, $count);
            $barW = min(28.0, max(5.0, $slotW * 0.62));
            $labelStep = $count > 18 ? 2 : 1;

            foreach ($series as $idx => $point) {
                $val = (float) ($point['salesUsd'] ?? 0);
                $bx = $plotX + ($idx * $slotW) + (($slotW - $barW) / 2);
                $bh = $axisMax > 0 ? ($val / $axisMax) * $plotH : 0.0;
                $by = $plotBottom - $bh;

                if ($val > 0) {
                    $color = ($idx === $peakIdx) ? self::C_GREEN : [0.235, 0.678, 0.459];
                    $this->drawRect($bx, $by, $barW, max(1.5, $bh), $color);
                    // Value label above active bars (skip cramped labels if too many bars)
                    if ($count <= 20 || $idx === $peakIdx || $val >= $maxVal * 0.4) {
                        $valText = $val >= 100 ? '$'.number_format($val, 0) : '$'.number_format($val, 2);
                        $this->drawTextCenter($bx + ($barW / 2), max($plotTop - 2, $by - 3.5), $valText, 5.7, $idx === $peakIdx, $idx === $peakIdx ? self::C_DARK : self::C_MUTED);
                    }
                } else {
                    $this->drawRect($bx, $plotBottom - 1.0, $barW, 1.0, [0.87, 0.91, 0.89]);
                }

                if ($idx % $labelStep === 0 || $idx === $count - 1) {
                    $tick = $this->pdfText((string) ($point['label'] ?? ''));
                    $this->drawTextCenter($bx + ($barW / 2), $plotBottom + 11, $tick, 6.2, false, self::C_MUTED);
                }
            }
        }

        // Peak legend chip top-right
        if ($maxVal > 0 && $peakIdx >= 0 && isset($series[$peakIdx])) {
            $peakLabel = $this->pdfText((string) ($series[$peakIdx]['label'] ?? ''));
            $chipText = "Peak: {$peakLabel} ($".number_format($maxVal, 2).')';
            $chipW = $this->measureText($chipText, 7.0, true) + 16;
            $this->drawRoundedRect($x + $w - 14 - $chipW, $top + 11, $chipW, 18, 9.0, self::C_MINT, self::C_MINT_BORDER, 0.5);
            $this->drawTextCenter($x + $w - 14 - ($chipW / 2), $top + 22.5, $chipText, 7.0, true, self::C_DARK);
        }

        if ($maxVal <= 0) {
            $this->drawTextCenter($plotX + ($plotW / 2), $plotTop + ($plotH / 2) + 3, 'No sales recorded in this period', 8.5, false, self::C_MUTED);
        }

        return $top + $cardH;
    }

    /** @param array<string, mixed> $summary */
    private function drawAnalyticsSplitRow(array $summary, float $top): float
    {
        $gap = 10.0;
        $leftW = 248.0;
        $rightW = self::CONTENT_W - $leftW - $gap;
        $cardH = 148.0;

        // --- LEFT CARD: Payment Method Breakdown ---
        $lx = self::MARGIN_X;
        $this->drawRoundedRect($lx, $top, $leftW, $cardH, 6.0, self::C_WHITE, self::C_BORDER, 0.6);
        $this->drawText($lx + 14, $top + 19, 'Payment Method Breakdown', 9.8, true, self::C_INK);
        $this->drawText($lx + 14, $top + 31, 'Share of total revenue by tender type', 7.0, false, self::C_MUTED);

        $payments = (array) ($summary['paymentBreakdown'] ?? []);
        $totalSales = (float) ($summary['totalSalesUsd'] ?? 0);
        $palette = [
            'Cash' => self::C_GREEN,
            'KHQR' => self::C_BLUE,
            'Card' => self::C_VIOLET,
            'Other' => self::C_AMBER,
        ];

        // Stacked horizontal bar
        $barX = $lx + 14;
        $barY = $top + 42;
        $barW = $leftW - 28;
        $barH = 16.0;
        $this->drawRoundedRect($barX, $barY, $barW, $barH, 3.0, [0.92, 0.945, 0.93]);
        if ($totalSales > 0) {
            $cursor = $barX;
            foreach ($payments as $p) {
                $amt = (float) ($p['amountUsd'] ?? 0);
                if ($amt <= 0) {
                    continue;
                }
                $segW = ($amt / $totalSales) * $barW;
                if ($cursor + $segW > $barX + $barW) {
                    $segW = ($barX + $barW) - $cursor;
                }
                $color = $palette[(string) ($p['key'] ?? 'Other')] ?? self::C_AMBER;
                $this->drawRect($cursor, $barY, max(1.0, $segW), $barH, $color);
                $cursor += $segW;
            }
        }

        // Legend rows
        $ry = $top + 74;
        foreach ($payments as $p) {
            $key = (string) ($p['key'] ?? 'Other');
            $label = $this->pdfText((string) ($p['label'] ?? $key));
            $amt = (float) ($p['amountUsd'] ?? 0);
            $cnt = (int) ($p['count'] ?? 0);
            $pct = (float) ($p['sharePct'] ?? 0);
            $color = $palette[$key] ?? self::C_AMBER;

            $this->drawRoundedRect($lx + 14, $ry - 6.5, 8.5, 8.5, 2.0, $color);
            $this->drawText($lx + 27, $ry, "{$label} ({$cnt})", 8.0, true, self::C_INK);
            $this->drawTextRight($lx + $leftW - 58, $ry, '$'.number_format($amt, 2), 8.0, true, self::C_INK);
            $this->drawTextRight($lx + $leftW - 14, $ry, number_format($pct, 1).'%', 7.5, false, self::C_MUTED);
            $this->drawStrokeLine($lx + 14, $ry + 6, $lx + $leftW - 14, $ry + 6, [0.93, 0.955, 0.94], 0.5);
            $ry += 18.0;
        }

        // --- RIGHT CARD: Top Selling Products Horizontal Bar Chart ---
        $rx = self::MARGIN_X + $leftW + $gap;
        $this->drawRoundedRect($rx, $top, $rightW, $cardH, 6.0, self::C_WHITE, self::C_BORDER, 0.6);
        $this->drawText($rx + 14, $top + 19, 'Top Products by Quantity Sold', 9.8, true, self::C_INK);
        $this->drawText($rx + 14, $top + 31, 'Best-performing items during this period', 7.0, false, self::C_MUTED);

        $topProducts = array_slice((array) ($summary['topProducts'] ?? []), 0, 5);
        if ($topProducts === []) {
            $this->drawTextCenter($rx + ($rightW / 2), $top + 88, 'No product sales recorded', 8.3, false, self::C_MUTED);
        } else {
            $maxQty = max(1, ...array_map(fn ($item): int => (int) ($item['quantity'] ?? 0), $topProducts));
            $py = $top + 48;
            $labelW = 112.0;
            $hbarX = $rx + 14 + $labelW;
            $hbarMaxW = $rightW - 14 - $labelW - 64;

            foreach ($topProducts as $idx => $item) {
                $fallback = 'Item #'.($idx + 1);
                $name = $this->pdfText((string) ($item['name'] ?? ''), $fallback);
                $qty = (int) ($item['quantity'] ?? 0);
                $rev = (float) ($item['revenueUsd'] ?? 0);
                $fillW = ($qty / $maxQty) * $hbarMaxW;

                $this->drawText($rx + 14, $py + 6.5, $this->truncate($name, 7.6, false, $labelW - 6), 7.6, $idx === 0, self::C_INK);
                $this->drawRoundedRect($hbarX, $py - 1.5, $hbarMaxW, 10.5, 3.0, [0.93, 0.96, 0.945]);
                $this->drawRoundedRect($hbarX, $py - 1.5, max(5.0, $fillW), 10.5, 3.0, $idx === 0 ? self::C_GREEN : [0.235, 0.678, 0.459]);
                $this->drawTextRight($rx + $rightW - 14, $py + 6.5, "{$qty} ($".number_format($rev, 2).')', 7.0, true, self::C_DARK);
                $py += 19.5;
            }
        }

        return $top + $cardH;
    }

    /** @param array<string, mixed> $summary */
    private function drawTopProductsTable(array $summary, float $top): float
    {
        $topProducts = array_slice((array) ($summary['topProducts'] ?? []), 0, 8);
        $x = self::MARGIN_X;
        $w = self::CONTENT_W;

        $this->drawText($x + 2, $top + 11, 'TOP SELLING PRODUCTS SUMMARY', 8.0, true, self::C_DARK);
        $tableTop = $top + 17;

        // Columns: #, Product, Qty, Revenue, Share %
        $cols = [
            ['label' => '#', 'w' => 30.0, 'align' => 'center'],
            ['label' => 'PRODUCT NAME', 'w' => 277.28, 'align' => 'left'],
            ['label' => 'QTY SOLD', 'w' => 68.0, 'align' => 'right'],
            ['label' => 'REVENUE (USD)', 'w' => 86.0, 'align' => 'right'],
            ['label' => 'SHARE %', 'w' => 66.0, 'align' => 'right'],
        ];

        $this->drawTableHeader($x, $tableTop, $cols, 21.0, self::C_DARK);
        $cy = $tableTop + 21.0;

        $totalItemRev = array_sum(array_map(fn ($item): float => (float) ($item['revenueUsd'] ?? 0), $topProducts));
        $totalItemQty = array_sum(array_map(fn ($item): int => (int) ($item['quantity'] ?? 0), $topProducts));

        if ($topProducts === []) {
            $this->drawRect($x, $cy, $w, 22.0, self::C_ZEBRA, self::C_BORDER, 0.4);
            $this->drawTextCenter($x + ($w / 2), $cy + 14.0, 'No product sales recorded for this period.', 7.8, false, self::C_MUTED);
            $cy += 22.0;
        } else {
            foreach ($topProducts as $idx => $item) {
                $rowH = 17.5;
                $bg = $idx % 2 === 1 ? self::C_ZEBRA : self::C_WHITE;
                $this->drawRect($x, $cy, $w, $rowH, $bg, self::C_BORDER, 0.3);

                $rev = (float) ($item['revenueUsd'] ?? 0);
                $qty = (int) ($item['quantity'] ?? 0);
                $share = $totalItemRev > 0 ? round(($rev / $totalItemRev) * 100, 1) : 0.0;
                $name = $this->pdfText((string) ($item['name'] ?? ''), 'Product #'.($idx + 1));

                $values = [
                    (string) ($idx + 1),
                    $name,
                    number_format($qty),
                    '$'.number_format($rev, 2),
                    number_format($share, 1).'%',
                ];
                $this->drawTableRowCells($x, $cy, $rowH, $cols, $values, 7.6, $idx < 3);
                $cy += $rowH;
            }

            // Footer total row
            $this->drawRect($x, $cy, $w, 19.0, self::C_MINT, self::C_MINT_BORDER, 0.5);
            $this->drawTableRowCells(
                $x,
                $cy,
                19.0,
                $cols,
                ['', 'Total (Top '.count($topProducts).' items)', number_format($totalItemQty), '$'.number_format($totalItemRev, 2), '100.0%'],
                7.6,
                true,
                self::C_DARK,
            );
            $cy += 19.0;
        }

        return $cy;
    }

    /** @param array<string, mixed> $summary */
    private function drawInsightsAndCashiers(array $summary, float $top): void
    {
        $gap = 10.0;
        $leftW = 305.0;
        $rightW = self::CONTENT_W - $leftW - $gap;

        $insights = (array) ($summary['insights'] ?? []);
        $cashiers = array_slice((array) ($summary['cashierBreakdown'] ?? []), 0, 5);
        $cardH = max(84.0, 34.0 + (max(count($insights), count($cashiers), 1) * 14.5));

        if ($top + $cardH > self::BODY_BOTTOM) {
            return;
        }

        // Left: Analytical Insights
        $lx = self::MARGIN_X;
        $this->drawRoundedRect($lx, $top, $leftW, $cardH, 6.0, self::C_MINT, self::C_MINT_BORDER, 0.6);
        $this->drawText($lx + 13, $top + 17, 'KEY ANALYTICAL INSIGHTS', 7.8, true, self::C_DARK);

        $iy = $top + 32;
        if ($insights === []) {
            $insights[] = 'No transactions recorded yet for this reporting period.';
        }
        foreach ($insights as $line) {
            $safe = $this->truncate($this->pdfText((string) $line), 7.4, false, $leftW - 34);
            $this->drawRoundedRect($lx + 13, $iy - 4.2, 4.0, 4.0, 2.0, self::C_GREEN);
            $this->drawText($lx + 22, $iy, $safe, 7.4, false, self::C_INK);
            $iy += 14.0;
        }

        // Right: Cashier Performance
        $rx = self::MARGIN_X + $leftW + $gap;
        $this->drawRoundedRect($rx, $top, $rightW, $cardH, 6.0, self::C_WHITE, self::C_BORDER, 0.6);
        $this->drawText($rx + 12, $top + 17, 'CASHIER PERFORMANCE', 7.8, true, self::C_DARK);

        $cy = $top + 30;
        $this->drawText($rx + 12, $cy, 'CASHIER', 6.5, true, self::C_MUTED);
        $this->drawTextRight($rx + $rightW - 64, $cy, 'ORDERS', 6.5, true, self::C_MUTED);
        $this->drawTextRight($rx + $rightW - 12, $cy, 'SALES', 6.5, true, self::C_MUTED);
        $this->drawStrokeLine($rx + 12, $cy + 4, $rx + $rightW - 12, $cy + 4, self::C_BORDER, 0.5);
        $cy += 15;

        if ($cashiers === []) {
            $this->drawText($rx + 12, $cy, 'No cashier activity', 7.2, false, self::C_MUTED);
        } else {
            foreach ($cashiers as $idx => $c) {
                $cname = $this->pdfText((string) ($c['name'] ?? ''), 'Staff #'.($idx + 1));
                $this->drawText($rx + 12, $cy, $this->truncate($cname, 7.3, false, $rightW - 110), 7.3, false, self::C_INK);
                $this->drawTextRight($rx + $rightW - 64, $cy, (string) ((int) ($c['orders'] ?? 0)), 7.3, false, self::C_MUTED);
                $this->drawTextRight($rx + $rightW - 12, $cy, '$'.number_format((float) ($c['salesUsd'] ?? 0), 2), 7.3, true, self::C_INK);
                $cy += 14.0;
            }
        }
    }

    /** @param array<string, mixed> $summary */
    private function renderOrderRecordsPages(array $summary): void
    {
        $orders = (array) ($summary['orders'] ?? []);
        $shopName = $this->pdfText((string) ($summary['shopName'] ?? 'Shop'), 'Shop');
        $period = $this->pdfText((string) ($summary['periodLabel'] ?? $summary['date'] ?? ''));

        $this->newPage();
        $y = $this->drawContinuationHeader($shopName, "Detailed Order Records  |  {$period} (ICT)", count($orders).' order(s)');

        $cols = [
            ['label' => '#', 'w' => 24.0, 'align' => 'center'],
            ['label' => 'INVOICE', 'w' => 86.0, 'align' => 'left'],
            ['label' => 'TIME', 'w' => 54.0, 'align' => 'left'],
            ['label' => 'CUSTOMER', 'w' => 70.0, 'align' => 'left'],
            ['label' => 'ITEMS', 'w' => 121.28, 'align' => 'left'],
            ['label' => 'PAYMENT', 'w' => 58.0, 'align' => 'center'],
            ['label' => 'STATUS', 'w' => 52.0, 'align' => 'center'],
            ['label' => 'TOTAL', 'w' => 62.0, 'align' => 'right'],
        ];

        $this->drawTableHeader(self::MARGIN_X, $y, $cols, 22.0, self::C_DARK);
        $y += 22.0;

        if ($orders === []) {
            $this->drawRect(self::MARGIN_X, $y, self::CONTENT_W, 28.0, self::C_ZEBRA, self::C_BORDER, 0.5);
            $this->drawTextCenter(self::MARGIN_X + (self::CONTENT_W / 2), $y + 17.5, 'No orders recorded during this reporting period.', 8.5, false, self::C_MUTED);
            $this->ordersEndY = $y + 38.0;

            return;
        }

        $subtotalSum = 0.0;
        $taxSum = 0.0;
        $discountSum = 0.0;
        $totalSum = 0.0;

        foreach ($orders as $idx => $order) {
            $rowH = 18.0;
            if ($y + $rowH > self::BODY_BOTTOM - 32) {
                $this->newPage();
                $y = $this->drawContinuationHeader($shopName, "Detailed Order Records (cont.)  |  {$period} (ICT)", count($orders).' order(s)');
                $this->drawTableHeader(self::MARGIN_X, $y, $cols, 22.0, self::C_DARK);
                $y += 22.0;
            }

            $bg = $idx % 2 === 1 ? self::C_ZEBRA : self::C_WHITE;
            $this->drawRect(self::MARGIN_X, $y, self::CONTENT_W, $rowH, $bg, self::C_BORDER, 0.3);

            $invoice = $this->pdfText((string) ($order['invoice'] ?? '-'));
            $time = $this->pdfText((string) ($order['time'] ?? '-'));
            $customer = $this->pdfText((string) ($order['customer'] ?? ''), 'Walk-in');
            $items = $this->pdfText((string) ($order['itemsSummary'] ?? ''), 'See caption');
            $payment = $this->pdfText((string) ($order['paymentLabel'] ?? $order['paymentMethod'] ?? '-'));
            $status = $this->pdfText((string) ($order['status'] ?? 'Complete'));
            $total = (float) ($order['total'] ?? 0);

            $subtotalSum += (float) ($order['subtotal'] ?? 0);
            $taxSum += (float) ($order['tax'] ?? 0);
            $discountSum += (float) ($order['discount'] ?? 0);
            $totalSum += $total;

            $values = [
                (string) ($idx + 1),
                $invoice,
                $time,
                $customer,
                $items,
                $payment,
                $status,
                '$'.number_format($total, 2),
            ];
            $this->drawTableRowCells(self::MARGIN_X, $y, $rowH, $cols, $values, 7.0, false, self::C_INK, [7]);
            $y += $rowH;
        }

        // Totals footer bar
        $summaryH = 38.0;
        if ($y + $summaryH > self::BODY_BOTTOM) {
            $this->newPage();
            $y = $this->drawContinuationHeader($shopName, "Order Totals Summary  |  {$period} (ICT)", '');
        }
        $this->drawRect(self::MARGIN_X, $y + 2, self::CONTENT_W, 34.0, self::C_MINT, self::C_MINT_BORDER, 0.7);
        $this->drawText(self::MARGIN_X + 12, $y + 16, 'TOTALS SUMMARY  ('.count($orders).' order(s))', 7.6, true, self::C_DARK);
        $metaLine = 'Subtotal: $'.number_format($subtotalSum, 2)
            .'   |   Discounts: -$'.number_format($discountSum, 2)
            .'   |   Tax: $'.number_format($taxSum, 2);
        $this->drawText(self::MARGIN_X + 12, $y + 29, $metaLine, 7.1, false, self::C_MUTED);
        $this->drawTextRight(self::PAGE_W - self::MARGIN_X - 12, $y + 17, '$'.number_format($totalSum, 2), 11.2, true, self::C_DARK);
        $khr = number_format((int) round($totalSum * (float) ($summary['exchangeRate'] ?? 4000))).' KHR';
        $this->drawTextRight(self::PAGE_W - self::MARGIN_X - 12, $y + 29, $khr, 7.2, false, self::C_MUTED);

        $this->ordersEndY = $y + 46.0;
    }

    private float $ordersEndY = 120.0;

    /** @param array<string, mixed> $summary */
    private function renderVoidedOrdersIfAny(array $summary): void
    {
        $voided = (array) ($summary['voidedOrders'] ?? []);
        if ($voided === []) {
            return;
        }

        $shopName = $this->pdfText((string) ($summary['shopName'] ?? 'Shop'), 'Shop');
        $y = $this->ordersEndY + 8.0;
        if ($y + 72 > self::BODY_BOTTOM) {
            $this->newPage();
            $y = $this->drawContinuationHeader($shopName, 'Voided / Refunded Orders', count($voided).' voided');
        }

        $this->drawText(self::MARGIN_X + 2, $y + 10, 'VOIDED / REFUNDED ORDERS', 8.0, true, self::C_RED);
        $y += 16.0;

        $cols = [
            ['label' => 'INVOICE', 'w' => 104.0, 'align' => 'left'],
            ['label' => 'TIME', 'w' => 62.0, 'align' => 'left'],
            ['label' => 'CUSTOMER', 'w' => 96.0, 'align' => 'left'],
            ['label' => 'REASON', 'w' => 195.28, 'align' => 'left'],
            ['label' => 'AMOUNT', 'w' => 70.0, 'align' => 'right'],
        ];

        $this->drawTableHeader(self::MARGIN_X, $y, $cols, 20.0, self::C_RED);
        $y += 20.0;

        foreach ($voided as $idx => $order) {
            if ($y + 17.5 > self::BODY_BOTTOM) {
                $this->newPage();
                $y = $this->drawContinuationHeader($shopName, 'Voided / Refunded Orders (cont.)', count($voided).' voided');
                $this->drawTableHeader(self::MARGIN_X, $y, $cols, 20.0, self::C_RED);
                $y += 20.0;
            }
            $this->drawRect(self::MARGIN_X, $y, self::CONTENT_W, 17.5, $idx % 2 === 1 ? self::C_RED_BG : self::C_WHITE, self::C_BORDER, 0.3);
            $values = [
                $this->pdfText((string) ($order['invoice'] ?? '-')),
                $this->pdfText((string) ($order['time'] ?? '-')),
                $this->pdfText((string) ($order['customer'] ?? ''), 'Walk-in'),
                $this->pdfText((string) ($order['reason'] ?? ''), '-'),
                '$'.number_format((float) ($order['total'] ?? 0), 2),
            ];
            $this->drawTableRowCells(self::MARGIN_X, $y, 17.5, $cols, $values, 7.0, false, self::C_INK, [4]);
            $y += 17.5;
        }
    }

    private function drawContinuationHeader(string $shopName, string $title, string $badge): float
    {
        $top = 24.0;
        $h = 38.0;
        $this->drawRoundedRect(self::MARGIN_X, $top, self::CONTENT_W, $h, 6.0, self::C_DARK);
        $this->drawText(self::MARGIN_X + 14, $top + 16, strtoupper($shopName), 6.8, true, [0.68, 0.92, 0.78]);
        $this->drawText(self::MARGIN_X + 14, $top + 30, $title, 11.2, true, self::C_WHITE);
        if ($badge !== '') {
            $this->drawTextRight(self::PAGE_W - self::MARGIN_X - 14, $top + 23, $badge, 8.0, true, [0.85, 0.97, 0.90]);
        }

        return $top + $h + 12.0;
    }

    /**
     * @param  array<int, array{label: string, w: float, align: string}>  $cols
     * @param  array<int, float>  $bgColor
     */
    private function drawTableHeader(float $x, float $top, array $cols, float $h, array $bgColor): void
    {
        $totalW = array_sum(array_column($cols, 'w'));
        $this->drawRect($x, $top, $totalW, $h, $bgColor);

        $cx = $x;
        foreach ($cols as $col) {
            $w = $col['w'];
            $align = $col['align'];
            $ty = $top + ($h / 2) + 2.5;
            if ($align === 'right') {
                $this->drawTextRight($cx + $w - 7, $ty, $col['label'], 6.6, true, self::C_WHITE);
            } elseif ($align === 'center') {
                $this->drawTextCenter($cx + ($w / 2), $ty, $col['label'], 6.6, true, self::C_WHITE);
            } else {
                $this->drawText($cx + 7, $ty, $col['label'], 6.6, true, self::C_WHITE);
            }
            $cx += $w;
        }
    }

    /**
     * @param  array<int, array{label: string, w: float, align: string}>  $cols
     * @param  array<int, string>  $values
     * @param  array<int, float>  $color
     * @param  array<int, int>  $boldCols
     */
    private function drawTableRowCells(
        float $x,
        float $top,
        float $h,
        array $cols,
        array $values,
        float $fontSize,
        bool $allBold = false,
        array $color = self::C_INK,
        array $boldCols = [],
    ): void {
        $cx = $x;
        foreach ($cols as $idx => $col) {
            $w = $col['w'];
            $align = $col['align'];
            $bold = $allBold || in_array($idx, $boldCols, true);
            $text = $this->truncate((string) ($values[$idx] ?? ''), $fontSize, $bold, $w - 11);
            $ty = $top + ($h / 2) + ($fontSize * 0.34);

            if ($align === 'right') {
                $this->drawTextRight($cx + $w - 7, $ty, $text, $fontSize, $bold, $color);
            } elseif ($align === 'center') {
                $this->drawTextCenter($cx + ($w / 2), $ty, $text, $fontSize, $bold, $color);
            } else {
                $this->drawText($cx + 7, $ty, $text, $fontSize, $bold, $color);
            }
            $cx += $w;
        }
    }

    private function niceAxisMax(float $maxVal): float
    {
        if ($maxVal <= 1) {
            return 1.0;
        }
        $exp = floor(log10($maxVal));
        $base = pow(10, $exp);
        $fraction = $maxVal / $base;
        if ($fraction <= 1.2) {
            $nice = 1.2;
        } elseif ($fraction <= 1.5) {
            $nice = 1.5;
        } elseif ($fraction <= 2.0) {
            $nice = 2.0;
        } elseif ($fraction <= 2.5) {
            $nice = 2.5;
        } elseif ($fraction <= 4.0) {
            $nice = 4.0;
        } elseif ($fraction <= 5.0) {
            $nice = 5.0;
        } elseif ($fraction <= 7.5) {
            $nice = 7.5;
        } else {
            $nice = 10.0;
        }

        return $nice * $base;
    }

    private function newPage(): void
    {
        $this->pages[] = '';
        $this->currentPage = count($this->pages) - 1;
    }

    private function append(string $cmd): void
    {
        $this->pages[$this->currentPage] .= $cmd."\n";
    }

    private function y(float $topY): string
    {
        return $this->f(self::PAGE_H - $topY);
    }

    private function f(float $n): string
    {
        return number_format($n, 2, '.', '');
    }

    /** @param array<int, float> $rgb */
    private function rgbFill(array $rgb): string
    {
        return sprintf('%.3F %.3F %.3F rg', $rgb[0], $rgb[1], $rgb[2]);
    }

    /** @param array<int, float> $rgb */
    private function rgbStroke(array $rgb): string
    {
        return sprintf('%.3F %.3F %.3F RG', $rgb[0], $rgb[1], $rgb[2]);
    }

    /**
     * @param  array<int, float>  $fill
     * @param  array<int, float>|null  $stroke
     */
    private function drawRect(float $x, float $top, float $w, float $h, array $fill, ?array $stroke = null, float $lineW = 0.5): void
    {
        $by = self::PAGE_H - ($top + $h);
        $cmd = 'q '.$this->rgbFill($fill);
        if ($stroke !== null) {
            $cmd .= ' '.$this->rgbStroke($stroke).' '.$this->f($lineW).' w';
        }
        $cmd .= ' '.$this->f($x).' '.$this->f($by).' '.$this->f($w).' '.$this->f($h).' re '.($stroke !== null ? 'B' : 'f').' Q';
        $this->append($cmd);
    }

    /**
     * @param  array<int, float>  $fill
     * @param  array<int, float>|null  $stroke
     */
    private function drawRoundedRect(float $x, float $top, float $w, float $h, float $r, array $fill, ?array $stroke = null, float $lineW = 0.5): void
    {
        $r = min($r, $w / 2, $h / 2);
        $k = 0.55228475 * $r;
        $y0 = self::PAGE_H - ($top + $h); // bottom
        $y1 = self::PAGE_H - $top; // top
        $x0 = $x;
        $x1 = $x + $w;

        $path = sprintf(
            '%.2F %.2F m %.2F %.2F l %.2F %.2F %.2F %.2F %.2F %.2F c %.2F %.2F l %.2F %.2F %.2F %.2F %.2F %.2F c %.2F %.2F l %.2F %.2F %.2F %.2F %.2F %.2F c %.2F %.2F l %.2F %.2F %.2F %.2F %.2F %.2F c h',
            $x0 + $r, $y0,
            $x1 - $r, $y0,
            $x1 - $r + $k, $y0, $x1, $y0 + $r - $k, $x1, $y0 + $r,
            $x1, $y1 - $r,
            $x1, $y1 - $r + $k, $x1 - $r + $k, $y1, $x1 - $r, $y1,
            $x0 + $r, $y1,
            $x0 + $r - $k, $y1, $x0, $y1 - $r + $k, $x0, $y1 - $r,
            $x0, $y0 + $r,
            $x0, $y0 + $r - $k, $x0 + $r - $k, $y0, $x0 + $r, $y0,
        );

        $cmd = 'q '.$this->rgbFill($fill);
        if ($stroke !== null) {
            $cmd .= ' '.$this->rgbStroke($stroke).' '.$this->f($lineW).' w';
        }
        $cmd .= ' '.$path.' '.($stroke !== null ? 'B' : 'f').' Q';
        $this->append($cmd);
    }

    /** @param array<int, float> $color */
    private function drawStrokeLine(float $x1, float $y1, float $x2, float $y2, array $color, float $lineW = 0.5): void
    {
        $this->append(sprintf(
            'q %s %.2F w %.2F %.2F m %.2F %.2F l S Q',
            $this->rgbStroke($color),
            $lineW,
            $x1,
            self::PAGE_H - $y1,
            $x2,
            self::PAGE_H - $y2,
        ));
    }

    /** @param array<int, float> $color */
    private function drawText(float $x, float $baselineTopY, string $text, float $size, bool $bold, array $color): void
    {
        if ($text === '') {
            return;
        }
        $font = $bold ? '/F2' : '/F1';
        $escaped = $this->escapePdfString($text);
        $this->append(sprintf(
            'BT %s %s %.2F Tf 1 0 0 1 %.2F %s Tm (%s) Tj ET',
            $this->rgbFill($color),
            $font,
            $size,
            $x,
            $this->y($baselineTopY),
            $escaped,
        ));
    }

    /** @param array<int, float> $color */
    private function drawTextRight(float $rightX, float $baselineTopY, string $text, float $size, bool $bold, array $color): void
    {
        $w = $this->measureText($text, $size, $bold);
        $this->drawText($rightX - $w, $baselineTopY, $text, $size, $bold, $color);
    }

    /** @param array<int, float> $color */
    private function drawTextCenter(float $centerX, float $baselineTopY, string $text, float $size, bool $bold, array $color): void
    {
        $w = $this->measureText($text, $size, $bold);
        $this->drawText($centerX - ($w / 2), $baselineTopY, $text, $size, $bold, $color);
    }

    private function measureText(string $text, float $size, bool $bold): float
    {
        $units = 0.0;
        $len = strlen($text);
        for ($i = 0; $i < $len; $i++) {
            $ch = $text[$i];
            if (str_contains('ilIjt.,:;\'|! ', $ch)) {
                $units += 0.28;
            } elseif (str_contains('fr()-[]', $ch)) {
                $units += 0.34;
            } elseif (str_contains('mwMW@%#', $ch)) {
                $units += 0.80;
            } elseif (ctype_upper($ch)) {
                $units += 0.64;
            } elseif (ctype_digit($ch)) {
                $units += 0.55;
            } else {
                $units += 0.51;
            }
        }

        return $units * $size * ($bold ? 1.06 : 1.0);
    }

    private function truncate(string $text, float $size, bool $bold, float $maxWidth): string
    {
        if ($maxWidth <= 0 || $this->measureText($text, $size, $bold) <= $maxWidth) {
            return $text;
        }
        $ellipsis = '...';
        $trimmed = $text;
        while (strlen($trimmed) > 1 && $this->measureText($trimmed.$ellipsis, $size, $bold) > $maxWidth) {
            $trimmed = substr($trimmed, 0, -1);
        }

        return rtrim($trimmed).$ellipsis;
    }

    /**
     * Convert UTF-8 string into clean WinAnsi-compatible PDF text.
     * Preserves Latin/English portions of mixed names and uses a readable fallback
     * when a label consists purely of non-Latin characters (e.g., Khmer).
     */
    private function pdfText(string $text, string $fallback = ''): string
    {
        $normalized = str_replace(
            ['—', '–', '•', '·', '…', '“', '”', '‘', '’', '×', '≤', '≥', "\r", "\n", "\t"],
            ['-', '-', '*', '|', '...', '"', '"', "'", "'", 'x', '<=', '>=', ' ', ' ', ' '],
            trim($text),
        );
        $normalized = preg_replace('/\s+/', ' ', $normalized) ?? '';
        if ($normalized === '') {
            return $fallback;
        }

        $hasNonWinAnsi = preg_match('/[^\x00-\x7F\xA0-\xFF]/u', $normalized) === 1;
        if ($hasNonWinAnsi) {
            $this->hasUnicodeFallback = true;
        }

        $converted = @iconv('UTF-8', 'Windows-1252//IGNORE', $normalized);
        $clean = trim(preg_replace('/\s+/', ' ', (string) ($converted === false ? '' : $converted)) ?? '');
        // Strip lone punctuation left after dropping non-Latin words (e.g., "2x " -> "2x")
        $clean = trim($clean, " \t\n\r\0\x0B,-|/");

        if ($clean === '') {
            return $fallback !== '' ? $fallback : 'Item';
        }

        return $clean;
    }

    private function escapePdfString(string $text): string
    {
        $safe = preg_replace('/[\x00-\x1F\x7F]/', ' ', $text) ?? '';

        return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $safe);
    }

    private function compilePdfDocument(): string
    {
        $objects = [];
        $addObject = function (string $body) use (&$objects): int {
            $objects[] = $body;

            return count($objects); // 1-indexed PDF object number
        };

        $catalogId = $addObject(''); // placeholder #1
        $pagesId = $addObject(''); // placeholder #2
        $fontRegularId = $addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        $fontBoldId = $addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

        $pageIds = [];
        $canCompress = function_exists('gzcompress');

        foreach ($this->pages as $streamContent) {
            $encoded = $canCompress ? @gzcompress($streamContent, 6) : false;
            if (is_string($encoded)) {
                $streamObj = '<< /Filter /FlateDecode /Length '.strlen($encoded)." >>\nstream\n{$encoded}\nendstream";
            } else {
                $streamObj = '<< /Length '.strlen($streamContent)." >>\nstream\n{$streamContent}\nendstream";
            }
            $contentId = $addObject($streamObj);

            $pageIds[] = $addObject(sprintf(
                '<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %.2F %.2F] /Resources << /Font << /F1 %d 0 R /F2 %d 0 R >> >> /Contents %d 0 R >>',
                $pagesId,
                self::PAGE_W,
                self::PAGE_H,
                $fontRegularId,
                $fontBoldId,
                $contentId,
            ));
        }

        $kids = implode(' ', array_map(fn (int $id): string => "{$id} 0 R", $pageIds));
        $objects[$pagesId - 1] = "<< /Type /Pages /Kids [{$kids}] /Count ".count($pageIds).' >>';
        $objects[$catalogId - 1] = "<< /Type /Catalog /Pages {$pagesId} 0 R >>";

        $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $offsets = [0];
        foreach ($objects as $idx => $body) {
            $offsets[] = strlen($pdf);
            $objNum = $idx + 1;
            $pdf .= "{$objNum} 0 obj\n{$body}\nendobj\n";
        }

        $xrefOffset = strlen($pdf);
        $totalObjs = count($objects) + 1;
        $pdf .= "xref\n0 {$totalObjs}\n";
        $pdf .= "0000000000 65535 f \n";
        for ($i = 1; $i < $totalObjs; $i++) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$i]);
        }

        $pdf .= "trailer\n<< /Size {$totalObjs} /Root {$catalogId} 0 R >>\nstartxref\n{$xrefOffset}\n%%EOF\n";

        return $pdf;
    }
}
