<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable(['shop_id', 'loyalty_card_id', 'order_id', 'client_request_id', 'amount', 'note', 'recorded_by', 'visited_at'])]
class LoyaltyVisit extends Model
{
    use BelongsToShop;
    protected function casts(): array
    {
        return [
            'amount' => 'float',
            'visited_at' => 'datetime',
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
