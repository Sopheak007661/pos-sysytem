<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'shop_id',
    'loyalty_card_id',
    'order_id',
    'dispatch_type',
    'channel',
    'status',
    'idempotency_key',
    'error',
    'payload_summary',
    'dispatched_by',
    'dispatched_at',
])]
class LoyaltyDispatchLog extends Model
{
    use BelongsToShop;

    public const TYPE_CARD_QR = 'card_qr';

    public const TYPE_RECEIPT = 'receipt';

    public const TYPE_REWARD = 'reward';

    public const CHANNEL_TELEGRAM = 'telegram';

    public const CHANNEL_PRINT = 'print';

    public const STATUS_SENT = 'sent';

    public const STATUS_PRINTED = 'printed';

    public const STATUS_BLOCKED = 'blocked';

    public const STATUS_FAILED = 'failed';

    protected function casts(): array
    {
        return [
            'payload_summary' => 'array',
            'dispatched_at' => 'datetime',
        ];
    }

    public function card(): BelongsTo
    {
        return $this->belongsTo(LoyaltyCard::class, 'loyalty_card_id');
    }

    public function dispatchedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dispatched_by');
    }
}
