<?php

namespace App\Models\Concerns;

use App\Models\Shop;
use App\Support\ShopContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

trait BelongsToShop
{
    protected static function bootBelongsToShop(): void
    {
        static::addGlobalScope('shop', function (Builder $builder): void {
            if (! app()->bound(ShopContext::class)) {
                return;
            }

            $context = app(ShopContext::class);
            if ($context->isBypassed()) {
                return;
            }

            $shopId = $context->resolveEffectiveShopId();
            if ($shopId !== null) {
                $builder->where($builder->getModel()->getTable().'.shop_id', $shopId);
            }
        });

        static::creating(function (Model $model): void {
            if ($model->getAttribute('shop_id') !== null) {
                return;
            }

            if (! app()->bound(ShopContext::class)) {
                return;
            }

            $shopId = app(ShopContext::class)->resolveEffectiveShopId();
            if ($shopId !== null) {
                $model->setAttribute('shop_id', $shopId);
            }
        });
    }

    public function shop(): BelongsTo
    {
        return $this->belongsTo(Shop::class, 'shop_id');
    }

    public function scopeWithoutShopScope(Builder $query): Builder
    {
        return $query->withoutGlobalScope('shop');
    }
}
