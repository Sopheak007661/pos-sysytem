<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'shop_id',
    'type',
    'category',
    'title',
    'amount',
    'currency',
    'amount_usd',
    'exchange_rate_snapshot',
    'transaction_date',
    'notes',
    'created_by',
])]
class FinancialTransaction extends Model
{
    use BelongsToShop;

    public const TYPE_INCOME = 'income';

    public const TYPE_SPENDING = 'spending';

    public const CURRENCY_USD = 'USD';

    public const CURRENCY_KHR = 'KHR';

    protected $table = 'financial_transactions';

    protected function casts(): array
    {
        return [
            'shop_id' => 'integer',
            'amount' => 'float',
            'amount_usd' => 'float',
            'exchange_rate_snapshot' => 'float',
            'transaction_date' => 'date:Y-m-d',
            'created_by' => 'integer',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return array<string, mixed> */
    public function toApiArray(): array
    {
        $creator = $this->relationLoaded('creator') ? $this->creator : null;

        return [
            'id' => $this->id,
            'shopId' => (int) $this->shop_id,
            'type' => (string) $this->type,
            'category' => (string) $this->category,
            'title' => (string) $this->title,
            'amount' => round((float) $this->amount, 2),
            'currency' => (string) $this->currency,
            'amountUsd' => round((float) $this->amount_usd, 2),
            'exchangeRateSnapshot' => round((float) ($this->exchange_rate_snapshot ?: 4000), 2),
            'transactionDate' => $this->transaction_date?->format('Y-m-d') ?? (string) $this->getRawOriginal('transaction_date'),
            'notes' => $this->notes,
            'createdBy' => $this->created_by !== null ? (int) $this->created_by : null,
            'createdByName' => $creator?->name,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
