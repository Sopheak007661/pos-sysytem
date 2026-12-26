<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StockItem;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class StockItemController extends Controller
{
    public function index(): JsonResponse
    {
        $items = StockItem::query()
            ->orderBy('name')
            ->get();

        $lowStockCount = $items->filter(fn (StockItem $item) => $item->isLowStock())->count();

        return response()->json([
            'data' => $items->map(fn (StockItem $item): array => $this->present($item))->values(),
            'summary' => [
                'totalItems' => $items->count(),
                'lowStockCount' => $lowStockCount,
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        abort_unless($shopId !== null, 422, 'Select a shop before creating a stock item.');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'sku' => ['nullable', 'string', 'max:64'],
            'unit' => ['nullable', 'string', 'max:32'],
            'quantity' => ['required', 'numeric', 'min:0', 'max:9999999'],
            'reorderLevel' => ['required', 'numeric', 'min:0', 'max:9999999'],
        ]);

        $item = StockItem::query()->create([
            'id' => (string) Str::orderedUuid(),
            'shop_id' => $shopId,
            'name' => $data['name'],
            'sku' => $data['sku'] ?? null,
            'unit' => $data['unit'] ?? 'pcs',
            'quantity' => (float) $data['quantity'],
            'reorder_level' => (float) $data['reorderLevel'],
        ]);

        return response()->json($this->present($item), 201);
    }

    public function update(Request $request, string $itemId): JsonResponse
    {
        $item = StockItem::query()->findOrFail($itemId);

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'sku' => ['nullable', 'string', 'max:64'],
            'unit' => ['nullable', 'string', 'max:32'],
            'quantity' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999'],
            'reorderLevel' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999999'],
        ]);

        $updates = [];
        if (array_key_exists('name', $data)) {
            $updates['name'] = $data['name'];
        }
        if (array_key_exists('sku', $data)) {
            $updates['sku'] = $data['sku'];
        }
        if (array_key_exists('unit', $data)) {
            $updates['unit'] = $data['unit'] ?: 'pcs';
        }
        if (array_key_exists('quantity', $data)) {
            $updates['quantity'] = (float) $data['quantity'];
        }
        if (array_key_exists('reorderLevel', $data)) {
            $updates['reorder_level'] = (float) $data['reorderLevel'];
        }

        $item->update($updates);

        return response()->json($this->present($item->refresh()));
    }

    public function destroy(string $itemId): JsonResponse
    {
        StockItem::query()->findOrFail($itemId)->delete();

        return response()->json(['message' => 'Stock item removed.']);
    }

    /** @return array<string, mixed> */
    private function present(StockItem $item): array
    {
        return [
            'id' => $item->id,
            'name' => $item->name,
            'sku' => $item->sku,
            'unit' => $item->unit,
            'quantity' => (float) $item->quantity,
            'reorderLevel' => (float) $item->reorder_level,
            'isLowStock' => $item->isLowStock(),
            'createdAt' => $item->created_at?->toISOString(),
            'updatedAt' => $item->updated_at?->toISOString(),
        ];
    }
}
