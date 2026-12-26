<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable(['id', 'shop_id', 'opened_by', 'opened_at', 'closed_at', 'order_count', 'sales_total', 'cash_total', 'card_total', 'qr_total', 'void_count', 'void_total'])]
class CafeShift extends Model
{
    use BelongsToShop, SoftDeletes;

    protected $table = 'shifts';

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'opened_at' => 'datetime',
            'closed_at' => 'datetime',
            'sales_total' => 'float',
            'cash_total' => 'float',
            'card_total' => 'float',
            'qr_total' => 'float',
            'void_count' => 'integer',
            'void_total' => 'float',
        ];
    }

    public function openedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'opened_by');
    }

    public function orders(): HasMany
    {
        return $this->hasMany(CafeOrder::class, 'shift_id');
    }
}
