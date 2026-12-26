<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['id', 'shop_id', 'name', 'category', 'description', 'price', 'image', 'available', 'barcode'])]
class Product extends Model
{
    use BelongsToShop;

    public $incrementing = false;

    protected $keyType = 'string';

    protected static function booted(): void
    {
        static::creating(function (Product $product): void {
            if (! blank($product->barcode)) {
                return;
            }

            do {
                $digits = (string) random_int(100000000000, 999999999999);
                $sum = 0;
                foreach (str_split($digits) as $index => $digit) {
                    $sum += (int) $digit * ($index % 2 === 0 ? 1 : 3);
                }
                $barcode = $digits.(string) ((10 - ($sum % 10)) % 10);
            } while (static::query()->where('barcode', $barcode)->exists());

            $product->barcode = $barcode;
        });
    }

    protected function casts(): array
    {
        return [
            'price' => 'float',
            'available' => 'boolean',
        ];
    }

    public function promotions(): BelongsToMany
    {
        return $this->belongsToMany(Promotion::class, 'promotion_products', 'product_id', 'promotion_id')
            ->withTimestamps();
    }
}
