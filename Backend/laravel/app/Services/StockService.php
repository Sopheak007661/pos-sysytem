<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\Shop;
use App\Models\StockItem;
use App\Models\StockMovement;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Throwable;

class StockService
{
    public function hasMovementsTable(): bool
    {
        static $cached = null;
        if ($cached === null) {
            $cached = Schema::hasTable('stock_movements');
        }

        return $cached;
    }

    public function hasEnhancedColumns(): bool
    {
        static $cached = null;
        if ($cached === null) {
            $cached = Schema::hasTable('stock_items')
                && Schema::hasColumn('stock_items', 'low_stock_alerted_at')
                && Schema::hasColumn('stock_items', 'last_restocked_at');
        }

        return $cached;
    }

    public function recordMovement(
        StockItem $item,
        string $action,
        float $previousQuantity,
        float $newQuantity,
        ?string $note = null,
        ?User $actor = null,
        ?string $orderId = null,
        ?string $actorNameOverride = null,
    ): ?StockMovement {
        if (! $this->hasMovementsTable()) {
            return null;
        }

        $safeAction = in_array($action, ['initial', 'restock', 'set', 'sale', 'adjustment'], true)
            ? $action
            : 'adjustment';

        $actorName = $actor?->name ?: ($actorNameOverride ?: 'System');

        return StockMovement::query()->create([
            'id' => (string) Str::orderedUuid(),
            'shop_id' => $item->shop_id,
            'stock_item_id' => $item->id,
            'product_id' => $item->product_id,
            'product_name' => $item->name,
            'action' => $safeAction,
            'quantity_change' => round($newQuantity - $previousQuantity, 2),
            'previous_quantity' => round($previousQuantity, 2),
            'new_quantity' => round($newQuantity, 2),
            'threshold_snapshot' => round((float) $item->low_stock_threshold, 2),
            'note' => $note ? Str::limit(trim($note), 255, '') : null,
            'order_id' => $orderId,
            'updated_by_id' => $actor?->id,
            'updated_by_name' => Str::limit($actorName, 120, ''),
            'created_at' => now(),
        ]);
    }

    /**
     * Synchronize the item's low-stock alert flag.
     * Automatically clears the alert once quantity exceeds threshold.
     *
     * @return array{isLowStock: bool, alertTriggered: bool, alertReset: bool}
     */
    public function syncLowStockAlertState(StockItem $item, ?float $previousQuantity = null): array
    {
        $isLow = $item->isLowStock();
        $wasAlerted = $this->hasEnhancedColumns() && $item->low_stock_alerted_at !== null;
        $alertTriggered = false;
        $alertReset = false;

        if ($isLow) {
            if ($previousQuantity === null || $previousQuantity > (float) $item->low_stock_threshold || ! $wasAlerted) {
                $alertTriggered = true;
            }
            if ($this->hasEnhancedColumns() && ! $wasAlerted) {
                $item->low_stock_alerted_at = now();
                $item->save();
            }
        } else {
            if ($wasAlerted) {
                $alertReset = true;
                $item->low_stock_alerted_at = null;
                $item->save();
            } elseif ($previousQuantity !== null && $previousQuantity <= (float) $item->low_stock_threshold) {
                $alertReset = true;
            }
        }

        return [
            'isLowStock' => $isLow,
            'alertTriggered' => $alertTriggered,
            'alertReset' => $alertReset,
        ];
    }

    /**
     * Deduct tracked stock for an order on Pro Plan shops and return any triggered low-stock alerts.
     *
     * @param  array<int, array<string, mixed>>  $lineItems
     * @return array<int, array<string, mixed>>
     */
    public function deductForOrder(Shop $shop, CafeOrder $order, array $lineItems, ?User $actor = null): array
    {
        if (strtolower((string) $shop->plan) !== 'pro' || ! Schema::hasTable('stock_items')) {
            return [];
        }

        $qtyByProduct = [];
        $qtyByName = [];
        $productIdByName = [];
        foreach ($lineItems as $line) {
            $qty = (float) ($line['quantity'] ?? 0);
            if ($qty <= 0) {
                continue;
            }
            $productId = $line['product_id'] ?? null;
            if ($productId) {
                $qtyByProduct[$productId] = ($qtyByProduct[$productId] ?? 0.0) + $qty;
            }
            $normalizedName = $this->normalizeItemName((string) ($line['name'] ?? ''));
            if ($normalizedName !== '') {
                $qtyByName[$normalizedName] = ($qtyByName[$normalizedName] ?? 0.0) + $qty;
                if ($productId && ! isset($productIdByName[$normalizedName])) {
                    $productIdByName[$normalizedName] = (string) $productId;
                }
            }
        }

        if ($qtyByProduct === [] && $qtyByName === []) {
            return [];
        }

        $triggeredAlerts = [];
        $deductedItemIds = [];
        $matchedProductIds = [];

        // 1. Match stock items explicitly linked by product_id first.
        if ($qtyByProduct !== []) {
            $linkedItems = StockItem::withoutGlobalScopes()
                ->where('shop_id', $shop->id)
                ->whereIn('product_id', array_keys($qtyByProduct))
                ->where('active', true)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($linkedItems as $item) {
                $deductQty = $qtyByProduct[$item->product_id] ?? 0.0;
                if ($deductQty <= 0) {
                    continue;
                }

                $deductedItemIds[$item->id] = true;
                $matchedProductIds[(string) $item->product_id] = true;

                $alert = $this->applySaleDeduction($item, $deductQty, $order, $actor);
                if ($alert !== null) {
                    $triggeredAlerts[] = $alert;
                }
            }
        }

        // 2. Fallback for unlinked custom items whose exact name matches an ordered product
        //    (e.g., when a shop owner typed the menu product name without selecting it from the picker).
        if ($qtyByName !== []) {
            $unlinkedItems = StockItem::withoutGlobalScopes()
                ->where('shop_id', $shop->id)
                ->whereNull('product_id')
                ->where('active', true)
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($unlinkedItems as $item) {
                if (isset($deductedItemIds[$item->id])) {
                    continue;
                }
                $normalizedStockName = $this->normalizeItemName((string) $item->name);
                if ($normalizedStockName === '' || ! isset($qtyByName[$normalizedStockName])) {
                    continue;
                }
                $candidateProductId = $productIdByName[$normalizedStockName] ?? null;
                if ($candidateProductId !== null && isset($matchedProductIds[$candidateProductId])) {
                    continue;
                }

                // Auto-link so future orders match by product_id directly and show the product photo/category.
                if ($candidateProductId !== null) {
                    $item->product_id = $candidateProductId;
                    $matchedProductIds[$candidateProductId] = true;
                }

                $deductedItemIds[$item->id] = true;
                $alert = $this->applySaleDeduction($item, $qtyByName[$normalizedStockName], $order, $actor);
                if ($alert !== null) {
                    $triggeredAlerts[] = $alert;
                }
            }
        }

        if ($triggeredAlerts !== [] && $shop->isTelegramBotReady() && filled($shop->telegram_chat_id)) {
            $this->sendTelegramLowStockAlert($shop, $order, $triggeredAlerts);
        }

        return $triggeredAlerts;
    }

    private function normalizeItemName(string $name): string
    {
        return mb_strtolower(trim(preg_replace('/\s+/u', ' ', $name) ?? $name), 'UTF-8');
    }

    /** @return array<string, mixed>|null */
    private function applySaleDeduction(StockItem $item, float $deductQty, CafeOrder $order, ?User $actor): ?array
    {
        $previousQty = (float) $item->quantity;
        $newQty = max(0.0, round($previousQty - $deductQty, 2));

        $item->quantity = $newQty;
        $item->save();

        $this->recordMovement(
            $item,
            'sale',
            $previousQty,
            $newQty,
            "Order {$order->invoice}",
            $actor,
            $order->id,
            $actor ? $actor->name : ($order->customer_name ? "Online ({$order->customer_name})" : 'Online order'),
        );

        $alertState = $this->syncLowStockAlertState($item, $previousQty);
        if (! $alertState['alertTriggered']) {
            return null;
        }

        return [
            'id' => $item->id,
            'productId' => $item->product_id,
            'name' => $item->name,
            'unit' => $item->unit ?: 'pcs',
            'quantity' => $newQty,
            'lowStockThreshold' => (float) $item->low_stock_threshold,
        ];
    }

    /** @param array<int, array<string, mixed>> $alerts */
    private function sendTelegramLowStockAlert(Shop $shop, CafeOrder $order, array $alerts): void
    {
        try {
            $messenger = app(TelegramMessenger::class);
            if (! $messenger->isConfigured($shop)) {
                return;
            }

            $lang = TelegramDailyReportService::resolveLanguage(request());
            if ($lang === 'km') {
                $lines = [
                    "⚠️ ដំណឹងស្តុកជិតអស់ — {$shop->name}",
                    "បង្កឡើងដោយវិក្កយបត្រ {$order->invoice}:",
                ];
                foreach ($alerts as $alert) {
                    $lines[] = "• {$alert['name']}: នៅសល់ {$alert['quantity']} {$alert['unit']} (កម្រិតដំណឹង <= {$alert['lowStockThreshold']})";
                }
            } else {
                $lines = [
                    "⚠️ Low Stock Alert — {$shop->name}",
                    "Triggered by order {$order->invoice}:",
                ];
                foreach ($alerts as $alert) {
                    $lines[] = "• {$alert['name']}: {$alert['quantity']} {$alert['unit']} left (alert <= {$alert['lowStockThreshold']})";
                }
            }

            $messenger->send((string) $shop->telegram_chat_id, implode("\n", $lines), $shop);
        } catch (Throwable $e) {
            Log::warning('Low stock Telegram alert failed', [
                'shop_id' => $shop->id,
                'order_id' => $order->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
