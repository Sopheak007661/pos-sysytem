<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['shop_id', 'loyalty_card_id', 'loyalty_rule_id', 'title', 'type', 'percent', 'reward_product_id', 'source', 'status', 'issued_at', 'used_at', 'order_id', 'notified_at', 'notify_error'])]
class LoyaltyReward extends Model
{
    use BelongsToShop;

    public const STATUS_AVAILABLE = 'available';

    public const STATUS_USED = 'used';

    public const STATUS_VOID = 'void';

    public const SOURCE_RULE = 'rule';

    public const SOURCE_SPECIAL_OFFER = 'special_offer';

    protected function casts(): array
    {
        return [
            'percent' => 'float',
            'issued_at' => 'datetime',
            'used_at' => 'datetime',
            'notified_at' => 'datetime',
        ];
    }

    public function card(): BelongsTo
    {
        return $this->belongsTo(LoyaltyCard::class, 'loyalty_card_id');
    }

    public function rule(): BelongsTo
    {
        return $this->belongsTo(LoyaltyRule::class, 'loyalty_rule_id');
    }

    public function rewardProduct(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'reward_product_id');
    }

    public function isExpiredRuleReward(): bool
    {
        if ($this->source !== self::SOURCE_RULE) {
            return false;
        }
        if (! $this->loyalty_rule_id) {
            return true;
        }
        $rule = $this->relationLoaded('rule') ? $this->rule : $this->rule()->first();

        return ! $rule || ! $rule->active;
    }
}
