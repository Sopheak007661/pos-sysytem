<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable(['id', 'shop_id', 'invoice', 'client_request_id', 'user_id', 'shift_id', 'loyalty_card_id', 'loyalty_reward_id', 'loyalty_discount', 'loyalty_reward_label', 'customer_name', 'customer_phone', 'customer_notes', 'delivery_address', 'latitude', 'longitude', 'phone_verified_at', 'cashier_name', 'payment_method', 'order_type', 'source', 'fulfillment_type', 'table_code', 'khqr_reference', 'payment_verified_at', 'status', 'voided_at', 'voided_by', 'void_reason', 'subtotal', 'tax_rate', 'tax', 'total'])]
class CafeOrder extends Model
{
    use BelongsToShop, SoftDeletes;

    protected $table = 'orders';

    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return [
            'subtotal' => 'float',
            'tax_rate' => 'float',
            'tax' => 'float',
            'total' => 'float',
            'loyalty_discount' => 'float',
            'latitude' => 'float',
            'longitude' => 'float',
            'phone_verified_at' => 'datetime',
            'voided_at' => 'datetime',
            'payment_verified_at' => 'datetime',
        ];
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class, 'order_id');
    }

    public function loyaltyCard(): BelongsTo
    {
        return $this->belongsTo(LoyaltyCard::class, 'loyalty_card_id');
    }

    public function loyaltyReward(): BelongsTo
    {
        return $this->belongsTo(LoyaltyReward::class, 'loyalty_reward_id');
    }
}
