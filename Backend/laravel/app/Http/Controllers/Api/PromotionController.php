<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\Promotion;
use App\Services\ActivityLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PromotionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $searchTerms = $this->searchTerms($request);
        $promotions = Promotion::query()
            ->when($searchTerms !== [], fn ($query) => $query->where(function ($query) use ($searchTerms) {
                foreach ($searchTerms as $term) {
                    $query->orWhere(fn ($matches) => $matches->where('name', 'like', "%{$term}%")
                        ->orWhereHas('products', fn ($products) => $products->where('name', 'like', "%{$term}%")));
                }
            }))
            ->with('products:id,name,price,available')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(10);

        return response()->json($promotions->through(fn (Promotion $promotion) => $this->promotionData($promotion)));
    }

    public function store(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $data = $this->validatedPromotion($request);
        $promotion = DB::transaction(function () use ($data): Promotion {
            $this->lockProducts($data['productIds']);
            if ($data['active']) {
                $this->ensureNoActivePromotion($data['productIds']);
            }

            $promotion = Promotion::query()->create([
                'name' => $data['name'],
                'discount_percent' => $data['discountPercent'],
                'active' => $data['active'],
            ]);
            $promotion->products()->sync($data['productIds']);

            return $promotion->load('products:id,name,price,available');
        });

        ActivityLogger::record('create_promotion', $request->user(), 'promotion', $promotion->id, [
            'name' => $promotion->name,
            'discountPercent' => (float) $promotion->discount_percent,
            'active' => (bool) $promotion->active,
            'productCount' => count($data['productIds']),
        ], $request);

        return response()->json($this->promotionData($promotion), 201);
    }

    public function update(Request $request, int $promotionId): JsonResponse
    {
        $this->managerOnly($request);
        $data = $this->validatedPromotion($request);
        $promotion = DB::transaction(function () use ($data, $promotionId): Promotion {
            $promotion = Promotion::query()->lockForUpdate()->findOrFail($promotionId);
            $this->lockProducts($data['productIds']);
            if ($data['active']) {
                $this->ensureNoActivePromotion($data['productIds'], $promotion->id);
            }

            $promotion->update([
                'name' => $data['name'],
                'discount_percent' => $data['discountPercent'],
                'active' => $data['active'],
            ]);
            $promotion->products()->sync($data['productIds']);

            return $promotion->refresh()->load('products:id,name,price,available');
        });

        ActivityLogger::record('update_promotion', $request->user(), 'promotion', $promotion->id, [
            'name' => $promotion->name,
            'discountPercent' => (float) $promotion->discount_percent,
            'active' => (bool) $promotion->active,
            'productCount' => count($data['productIds']),
        ], $request);

        return response()->json($this->promotionData($promotion));
    }

    public function destroy(Request $request, int $promotionId): JsonResponse
    {
        $this->managerOnly($request);
        $promotion = Promotion::query()->findOrFail($promotionId);
        $name = $promotion->name;
        $promotion->delete();

        ActivityLogger::record('delete_promotion', $request->user(), 'promotion', $promotionId, [
            'name' => $name,
        ], $request);

        return response()->json(['message' => 'Promotion removed.']);
    }

    private function validatedPromotion(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'discountPercent' => ['required', 'numeric', 'gt:0', 'lte:100'],
            'active' => ['required', 'boolean'],
            'productIds' => ['required', 'array', 'min:1', 'max:1000'],
            'productIds.*' => ['required', 'string', 'distinct', 'exists:products,id'],
        ]);
    }

    private function lockProducts(array $productIds): void
    {
        $lockedIds = Product::query()
            ->whereIn('id', $productIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id')
            ->all();

        if (count($lockedIds) !== count($productIds)) {
            throw ValidationException::withMessages([
                'productIds' => ['One or more selected products no longer exist.'],
            ]);
        }
    }

    private function ensureNoActivePromotion(array $productIds, ?int $exceptPromotionId = null): void
    {
        $conflict = DB::table('promotion_products')
            ->join('promotions', 'promotions.id', '=', 'promotion_products.promotion_id')
            ->whereIn('promotion_products.product_id', $productIds)
            ->where('promotions.active', true)
            ->when($exceptPromotionId, fn ($query) => $query->where('promotions.id', '!=', $exceptPromotionId))
            ->exists();

        if ($conflict) {
            throw ValidationException::withMessages([
                'productIds' => ['A selected product is already in another active promotion.'],
            ]);
        }
    }

    private function promotionData(Promotion $promotion): array
    {
        return [
            'id' => $promotion->id,
            'name' => $promotion->name,
            'discountPercent' => (float) $promotion->discount_percent,
            'active' => (bool) $promotion->active,
            'products' => $promotion->products->map(fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'price' => (float) $product->price,
                'available' => (bool) $product->available,
            ])->values(),
            'createdAt' => $promotion->created_at?->toISOString(),
            'updatedAt' => $promotion->updated_at?->toISOString(),
        ];
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can manage promotions.');
    }

    /** @return list<string> */
    private function searchTerms(Request $request): array
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'searchTerms' => ['sometimes', 'array', 'max:21'],
            'searchTerms.*' => ['string', 'max:120'],
        ]);
        $terms = array_merge([$filters['search'] ?? ''], $filters['searchTerms'] ?? []);

        return array_values(array_slice(array_unique(array_filter(array_map(
            fn (string $term): string => trim($term),
            $terms
        ))), 0, 21));
    }
}
