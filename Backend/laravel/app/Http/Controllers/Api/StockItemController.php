<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\StockItem;
use App\Models\StockMovement;
use App\Services\StockService;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class StockItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $status = strtolower(trim((string) $request->query('status', 'all')));

        $allItems = StockItem::query()
            ->with('product:id,name,category,image,price,available,barcode')
            ->orderBy('name')
            ->get();

        $lowStockItems = $allItems
            ->filter(fn (StockItem $item): bool => $item->isLowStock())
            ->sortBy(fn (StockItem $item): float => (float) $item->quantity - (float) $item->low_stock_threshold)
            ->values();

        $filtered = $allItems->filter(function (StockItem $item) use ($search, $status): bool {
            if ($status === 'low' && ! $item->isLowStock()) {
                return false;
            }
            if ($status === 'healthy' && $item->isLowStock()) {
                return false;
            }
            if ($search !== '') {
                $needle = mb_strtolower($search);
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $item->name,
                    $item->sku,
                    $item->product?->name,
                    $item->product?->category,
                    $item->product?->barcode,
                ])));
                if (! str_contains($haystack, $needle)) {
                    return false;
                }
            }

            return true;
        })->values();

        return response()->json([
            'data' => $filtered->map(fn (StockItem $item): array => $this->present($item))->values(),
            'alerts' => $lowStockItems->map(fn (StockItem $item): array => $this->present($item))->values(),
            'summary' => [
                'totalItems' => $allItems->count(),
                'lowStockCount' => $lowStockItems->count(),
                'healthyCount' => max(0, $allItems->count() - $lowStockItems->count()),
            ],
        ]);
    }

    public function store(Request $request, StockService $stockService): JsonResponse
    {
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        abort_unless($shopId !== null, 422, 'Select a shop before creating a stock item.');

        $data = $request->validate([
            'productId' => ['nullable', 'string', 'max:64'],
            'name' => ['nullable', 'string', 'max:120'],
            'sku' => ['nullable', 'string', 'max:64'],
            'unit' => ['nullable', 'string', 'max:32'],
            'quantity' => ['required', 'numeric', 'min:0', 'max:9999999'],
            'lowStockThreshold' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'reorderLevel' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $product = null;
        if (filled($data['productId'] ?? null)) {
            $product = Product::query()
                ->where('shop_id', $shopId)
                ->whereKey((string) $data['productId'])
                ->first();
            abort_if(! $product, 422, 'Selected product was not found in this shop.');

            $existing = StockItem::query()
                ->where('shop_id', $shopId)
                ->where('product_id', $product->id)
                ->exists();
            if ($existing) {
                abort(422, 'This product is already being tracked. Use Restock or Edit to update its stock.');
            }
        }

        $name = trim((string) ($data['name'] ?? ($product?->name ?? '')));
        abort_if($name === '', 422, 'Select a product or enter an item name.');

        // If user entered a custom item name or SKU matching an untracked product in this shop, link it automatically.
        if (! $product) {
            $product = $this->findMatchingProduct($shopId, $name, $data['sku'] ?? null);
        }

        $threshold = (float) ($data['lowStockThreshold'] ?? $data['reorderLevel'] ?? 5);
        $quantity = round((float) $data['quantity'], 2);
        $hasSkuCol = Schema::hasColumn('stock_items', 'sku');
        $hasAlertCol = $stockService->hasEnhancedColumns();

        $attributes = [
            'id' => (string) Str::orderedUuid(),
            'shop_id' => $shopId,
            'product_id' => $product?->id,
            'name' => $name,
            'unit' => trim((string) ($data['unit'] ?? 'pcs')) ?: 'pcs',
            'quantity' => $quantity,
            'low_stock_threshold' => round($threshold, 2),
            'active' => true,
        ];
        if ($hasSkuCol) {
            $attributes['sku'] = filled($data['sku'] ?? null)
                ? trim((string) $data['sku'])
                : ($product?->barcode ?: null);
        }
        if ($hasAlertCol && $quantity <= $threshold) {
            $attributes['low_stock_alerted_at'] = now();
        }

        $item = DB::transaction(function () use ($attributes, $stockService, $request, $data, $quantity) {
            $created = StockItem::query()->create($attributes);
            $stockService->recordMovement(
                $created,
                'initial',
                0.0,
                $quantity,
                filled($data['note'] ?? null) ? trim((string) $data['note']) : 'Initial stock setup',
                $request->user(),
            );

            return $created->load('product:id,name,category,image,price,available,barcode');
        });

        return response()->json($this->present($item), 201);
    }

    public function update(Request $request, string $itemId, StockService $stockService): JsonResponse
    {
        $item = StockItem::query()->findOrFail($itemId);

        $data = $request->validate([
            'productId' => ['nullable', 'string', 'max:64'],
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'sku' => ['nullable', 'string', 'max:64'],
            'unit' => ['nullable', 'string', 'max:32'],
            'quantity' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999'],
            'lowStockThreshold' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999'],
            'reorderLevel' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999'],
            'active' => ['sometimes', 'boolean'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $previousQty = (float) $item->quantity;
        $hasSkuCol = Schema::hasColumn('stock_items', 'sku');
        $shopId = (int) $item->shop_id;

        $explicitProduct = null;
        if (array_key_exists('productId', $data) && filled($data['productId'])) {
            $explicitProduct = Product::query()
                ->where('shop_id', $shopId)
                ->whereKey((string) $data['productId'])
                ->first();
            abort_if(! $explicitProduct, 422, 'Selected product was not found in this shop.');

            $taken = StockItem::query()
                ->where('shop_id', $shopId)
                ->where('product_id', $explicitProduct->id)
                ->where('id', '!=', $item->id)
                ->exists();
            if ($taken) {
                abort(422, 'This product is already linked to another stock item.');
            }
        }

        $result = DB::transaction(function () use ($item, $data, $previousQty, $hasSkuCol, $stockService, $request, $explicitProduct, $shopId) {
            $updates = [];
            if (array_key_exists('productId', $data)) {
                $updates['product_id'] = $explicitProduct?->id;
            }
            if (array_key_exists('name', $data)) {
                $updates['name'] = trim((string) $data['name']);
            }
            if ($hasSkuCol && array_key_exists('sku', $data)) {
                $updates['sku'] = filled($data['sku']) ? trim((string) $data['sku']) : null;
            }
            if (array_key_exists('unit', $data)) {
                $updates['unit'] = trim((string) ($data['unit'] ?: 'pcs')) ?: 'pcs';
            }
            if (array_key_exists('active', $data)) {
                $updates['active'] = (bool) $data['active'];
            }
            if (array_key_exists('lowStockThreshold', $data) || array_key_exists('reorderLevel', $data)) {
                $updates['low_stock_threshold'] = round((float) ($data['lowStockThreshold'] ?? $data['reorderLevel']), 2);
            }
            if (array_key_exists('quantity', $data)) {
                $updates['quantity'] = round((float) $data['quantity'], 2);
            }

            // If still unlinked after saving edits, auto-match by exact name or barcode when untracked.
            $nextProductId = array_key_exists('product_id', $updates) ? $updates['product_id'] : $item->product_id;
            if (! $nextProductId) {
                $matched = $this->findMatchingProduct(
                    $shopId,
                    (string) ($updates['name'] ?? $item->name),
                    array_key_exists('sku', $updates) ? $updates['sku'] : $item->getAttribute('sku'),
                    $item->id,
                );
                if ($matched) {
                    $updates['product_id'] = $matched->id;
                }
            }

            $item->update($updates);
            $item->refresh();

            $newQty = (float) $item->quantity;
            if (array_key_exists('quantity', $data) && abs($newQty - $previousQty) > 0.0001) {
                $stockService->recordMovement(
                    $item,
                    'set',
                    $previousQty,
                    $newQty,
                    filled($data['note'] ?? null) ? trim((string) $data['note']) : 'Stock updated',
                    $request->user(),
                );
            }

            $alertState = $stockService->syncLowStockAlertState($item, $previousQty);

            return [
                'item' => $item->load('product:id,name,category,image,price,available,barcode'),
                'alertState' => $alertState,
            ];
        });

        return response()->json([
            ...$this->present($result['item']),
            'alertTriggered' => $result['alertState']['alertTriggered'],
            'alertReset' => $result['alertState']['alertReset'],
        ]);
    }

    public function restock(Request $request, string $itemId, StockService $stockService): JsonResponse
    {
        $data = $request->validate([
            'mode' => ['nullable', Rule::in(['add', 'set'])],
            'quantity' => ['required', 'numeric', 'min:0', 'max:9999999'],
            'lowStockThreshold' => ['nullable', 'numeric', 'min:0', 'max:9999999'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $mode = $data['mode'] ?? 'add';
        $inputQty = round((float) $data['quantity'], 2);
        if ($mode === 'add' && $inputQty <= 0) {
            abort(422, 'Enter a restock quantity greater than 0.');
        }

        $result = DB::transaction(function () use ($itemId, $data, $mode, $inputQty, $stockService, $request) {
            $item = StockItem::query()->lockForUpdate()->findOrFail($itemId);
            $previousQty = (float) $item->quantity;
            $newQty = $mode === 'set'
                ? $inputQty
                : round($previousQty + $inputQty, 2);

            $item->quantity = $newQty;
            if (array_key_exists('lowStockThreshold', $data) && $data['lowStockThreshold'] !== null) {
                $item->low_stock_threshold = round((float) $data['lowStockThreshold'], 2);
            }
            if ($stockService->hasEnhancedColumns() && $mode === 'add') {
                $item->last_restocked_at = now();
            }
            $item->save();

            $action = $mode === 'set' ? 'set' : 'restock';
            $defaultNote = $mode === 'set'
                ? "Stock adjusted to {$newQty}"
                : "Restocked +{$inputQty} {$item->unit}";

            $movement = $stockService->recordMovement(
                $item,
                $action,
                $previousQty,
                $newQty,
                filled($data['note'] ?? null) ? trim((string) $data['note']) : $defaultNote,
                $request->user(),
            );

            $alertState = $stockService->syncLowStockAlertState($item, $previousQty);

            return [
                'item' => $item->load('product:id,name,category,image,price,available,barcode'),
                'movement' => $movement,
                'alertState' => $alertState,
            ];
        });

        return response()->json([
            'item' => $this->present($result['item']),
            'movement' => $result['movement'] ? $this->presentMovement($result['movement']) : null,
            'isLowStock' => $result['alertState']['isLowStock'],
            'alertTriggered' => $result['alertState']['alertTriggered'],
            'alertReset' => $result['alertState']['alertReset'],
        ]);
    }

    public function history(Request $request, StockService $stockService): JsonResponse
    {
        if (! $stockService->hasMovementsTable()) {
            return response()->json(['data' => []]);
        }

        $search = trim((string) $request->query('search', ''));
        $action = strtolower(trim((string) $request->query('action', '')));
        $stockItemId = trim((string) $request->query('stockItemId', ''));
        $limit = max(1, min(300, (int) $request->query('limit', 150)));

        $query = StockMovement::query()->orderByDesc('created_at')->orderByDesc('id');

        if ($stockItemId !== '') {
            $query->where('stock_item_id', $stockItemId);
        }
        if ($action !== '' && $action !== 'all') {
            $query->where('action', $action);
        }
        if ($search !== '') {
            $needle = '%'.mb_strtolower($search).'%';
            $query->where(function ($q) use ($needle): void {
                $q->whereRaw('LOWER(product_name) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(COALESCE(note, \'\')) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(COALESCE(updated_by_name, \'\')) LIKE ?', [$needle]);
            });
        }

        $rows = $query->limit($limit)->get();

        return response()->json([
            'data' => $rows->map(fn (StockMovement $movement): array => $this->presentMovement($movement))->values(),
        ]);
    }

    public function destroy(string $itemId): JsonResponse
    {
        StockItem::query()->findOrFail($itemId)->delete();

        return response()->json(['message' => 'Stock item removed.']);
    }

    /** @return array<string, mixed> */
    private function present(StockItem $item): array
    {
        $threshold = (float) $item->low_stock_threshold;
        $product = $item->relationLoaded('product') ? $item->product : null;

        return [
            'id' => $item->id,
            'productId' => $item->product_id,
            'productName' => $product?->name ?? $item->name,
            'productCategory' => $product?->category,
            'productImage' => $product?->image,
            'name' => $item->name,
            'sku' => $item->getAttribute('sku') ?? ($product?->barcode ?: null),
            'unit' => $item->unit ?: 'pcs',
            'quantity' => (float) $item->quantity,
            'lowStockThreshold' => $threshold,
            'reorderLevel' => $threshold,
            'active' => (bool) $item->active,
            'isLowStock' => $item->isLowStock(),
            'lowStockAlertedAt' => $item->low_stock_alerted_at?->toISOString(),
            'lastRestockedAt' => $item->last_restocked_at?->toISOString(),
            'createdAt' => $item->created_at?->toISOString(),
            'updatedAt' => $item->updated_at?->toISOString(),
        ];
    }

    /** @return array<string, mixed> */
    private function presentMovement(StockMovement $movement): array
    {
        return [
            'id' => $movement->id,
            'stockItemId' => $movement->stock_item_id,
            'productId' => $movement->product_id,
            'productName' => $movement->product_name,
            'action' => $movement->action,
            'quantityChange' => (float) $movement->quantity_change,
            'previousQuantity' => (float) $movement->previous_quantity,
            'newQuantity' => (float) $movement->new_quantity,
            'thresholdSnapshot' => $movement->threshold_snapshot !== null ? (float) $movement->threshold_snapshot : null,
            'note' => $movement->note,
            'orderId' => $movement->order_id,
            'updatedById' => $movement->updated_by_id,
            'updatedByName' => $movement->updated_by_name ?: 'System',
            'createdAt' => $movement->created_at?->toISOString(),
        ];
    }

    private function findMatchingProduct(int $shopId, string $name, ?string $sku = null, ?string $ignoreStockItemId = null): ?Product
    {
        $trackedIds = StockItem::query()
            ->where('shop_id', $shopId)
            ->whereNotNull('product_id')
            ->when($ignoreStockItemId !== null, fn ($q) => $q->where('id', '!=', $ignoreStockItemId))
            ->pluck('product_id')
            ->all();

        $cleanSku = trim((string) ($sku ?? ''));
        if ($cleanSku !== '') {
            $byBarcode = Product::query()
                ->where('shop_id', $shopId)
                ->where('barcode', $cleanSku)
                ->when($trackedIds !== [], fn ($q) => $q->whereNotIn('id', $trackedIds))
                ->first();
            if ($byBarcode) {
                return $byBarcode;
            }
        }

        $normalizedName = mb_strtolower(trim(preg_replace('/\s+/u', ' ', $name) ?? $name), 'UTF-8');
        if ($normalizedName === '') {
            return null;
        }

        return Product::query()
            ->where('shop_id', $shopId)
            ->when($trackedIds !== [], fn ($q) => $q->whereNotIn('id', $trackedIds))
            ->get(['id', 'name', 'barcode'])
            ->first(function (Product $product) use ($normalizedName): bool {
                $candidate = mb_strtolower(trim(preg_replace('/\s+/u', ' ', (string) $product->name) ?? (string) $product->name), 'UTF-8');

                return $candidate === $normalizedName;
            });
    }
}
