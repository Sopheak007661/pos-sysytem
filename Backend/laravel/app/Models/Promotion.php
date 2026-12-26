<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['shop_id', 'name', 'discount_percent', 'active'])]
class Promotion extends Model
{
    use BelongsToShop;
    protected function casts(): array
    {
        return [
            'discount_percent' => 'float',
            'active' => 'boolean',
        ];
    }

    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'promotion_products', 'promotion_id', 'product_id')
            ->withTimestamps();
    }
}
