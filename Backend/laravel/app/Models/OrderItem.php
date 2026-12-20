<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['order_id', 'product_id', 'name', 'price', 'quantity', 'original_price', 'promotion_name', 'discount_percent'])]
class OrderItem extends Model
{
    protected function casts(): array
    {
        return [
            'price' => 'float',
            'quantity' => 'integer',
            'original_price' => 'float',
            'discount_percent' => 'float',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'product_id');
    }
}
