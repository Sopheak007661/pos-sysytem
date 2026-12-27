<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'id',
    'shop_id',
    'stock_item_id',
    'product_id',
    'product_name',
    'action',
    'quantity_change',
    'previous_quantity',
    'new_quantity',
    'threshold_snapshot',
    'note',
    'order_id',
    'updated_by_id',
    'updated_by_name',
    'created_at',
])]
class StockMovement extends Model
{
    use BelongsToShop;

    public $incrementing = false;

    public $timestamps = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'quantity_change' => 'float',
            'previous_quantity' => 'float',
            'new_quantity' => 'float',
            'threshold_snapshot' => 'float',
            'created_at' => 'datetime',
        ];
    }

    public function stockItem(): BelongsTo
    {
        return $this->belongsTo(StockItem::class, 'stock_item_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'product_id');
    }
}
