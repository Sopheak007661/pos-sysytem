<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

#[Fillable([
    'shop_id',
    'loyalty_card_id',
    'order_id',
    'type',
    'points_delta',
    'amount',
    'balance_after',
    'idempotency_key',
    'reference',
    'note',
    'recorded_by',
    'created_at',
])]
class LoyaltyTransaction extends Model
{
    use BelongsToShop;

    public const UPDATED_AT = null;

    public const TYPE_EARN = 'earn';

    public const TYPE_REDEEM = 'redeem';

    public const TYPE_ADJUST = 'adjust';

    public const TYPE_REVERSAL = 'reversal';

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new LogicException('Loyalty transactions are immutable and cannot be updated.');
        });

        static::deleting(function (): void {
            throw new LogicException('Loyalty transactions are immutable and cannot be deleted.');
        });
    }

    protected function casts(): array
    {
        return [
            'points_delta' => 'integer',
            'amount' => 'float',
            'balance_after' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    public function card(): BelongsTo
    {
        return $this->belongsTo(LoyaltyCard::class, 'loyalty_card_id');
    }

    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
