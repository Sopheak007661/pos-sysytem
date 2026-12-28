<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'shop_id',
    'loyalty_card_id',
    'token_hash',
    'token_type',
    'order_id',
    'telegram_chat_id',
    'telegram_username',
    'verified_via',
    'expires_at',
    'used_at',
    'created_by',
])]
class LoyaltyTelegramBinding extends Model
{
    use BelongsToShop;

    public const TYPE_BIND = 'bind';

    public const TYPE_RECEIPT = 'rcpt';

    public const VIA_BOT_START = 'bot_start';

    public const VIA_MINI_APP = 'mini_app';

    public const VIA_CONTACT = 'contact';

    protected $hidden = ['token_hash'];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'used_at' => 'datetime',
        ];
    }

    public function card(): BelongsTo
    {
        return $this->belongsTo(LoyaltyCard::class, 'loyalty_card_id');
    }
}
