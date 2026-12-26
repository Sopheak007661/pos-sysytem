<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['shop_id', 'name', 'required_visits', 'required_spend', 'reward_type', 'reward_percent', 'reward_product_id', 'active'])]
class LoyaltyRule extends Model
{
    use BelongsToShop;

    public const REWARD_PERCENT = 'percent_discount';

    public const REWARD_FREE_PRODUCT = 'free_product';

    protected function casts(): array
    {
        return [
            'required_visits' => 'integer',
            'required_spend' => 'float',
            'reward_percent' => 'float',
            'active' => 'boolean',
        ];
    }

    public function rewardProduct(): BelongsTo
    {
        return $this->belongsTo(Product::class, 'reward_product_id');
    }

    public function rewards(): HasMany
    {
        return $this->hasMany(LoyaltyReward::class, 'loyalty_rule_id');
    }
}
