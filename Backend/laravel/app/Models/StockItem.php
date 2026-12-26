<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['id', 'shop_id', 'product_id', 'name', 'unit', 'quantity', 'low_stock_threshold', 'active'])]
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
}
