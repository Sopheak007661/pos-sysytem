<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'id',
    'shop_id',
    'product_id',
    'name',
    'sku',
    'unit',
    'quantity',
    'low_stock_threshold',
    'active',
    'low_stock_alerted_at',
    'last_restocked_at',
])]
class StockItem extends Model
{
    use BelongsToShop;

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'quantity' => 'float',
            'low_stock_threshold' => 'float',
            'active' => 'boolean',
            'low_stock_alerted_at' => 'datetime',
            'last_restocked_at' => 'datetime',
        ];
    }

    public function isLowStock(): bool
    {
        return $this->active && $this->quantity <= $this->low_stock_threshold;
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'product_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(StockMovement::class, 'stock_item_id')->orderByDesc('created_at');
    }
}
