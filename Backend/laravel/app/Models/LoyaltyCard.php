<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

#[Fillable([
    'shop_id',
    'code',
    'member_code',
    'card_qr_token',
    'name',
    'phone',
    'telegram_chat_id',
    'note',
    'total_visits',
    'total_spent',
    'cycle_visits',
    'cycle_spend',
    'points_balance',
    'card_issued_at',
    'card_sent_at',
    'card_printed_at',
    'created_by',
])]
class LoyaltyCard extends Model
{
    use BelongsToShop;

    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    protected $attributes = [
        'total_visits' => 0,
        'total_spent' => 0,
        'cycle_visits' => 0,
        'cycle_spend' => 0,
        'points_balance' => 0,
    ];

    protected static function booted(): void
    {
        static::creating(function (LoyaltyCard $card): void {
            $shopId = $card->shop_id;

            // Normalize blank identifiers to null so composite UNIQUE indexes ignore unbound rows.
            if (is_string($card->telegram_chat_id) && trim($card->telegram_chat_id) === '') {
                $card->telegram_chat_id = null;
            }
            if (is_string($card->phone) && trim($card->phone) === '') {
                $card->phone = null;
            }

            if (blank($card->code) && ! blank($card->member_code)) {
                $card->code = strtoupper(trim((string) $card->member_code));
            }
            if (blank($card->code)) {
                do {
                    $code = 'GD-'.self::randomCode();
                    $exists = static::withoutShopScope()
                        ->when($shopId !== null, fn ($q) => $q->where('shop_id', $shopId))
                        ->where(fn ($q) => $q->where('code', $code)->orWhere('member_code', $code))
                        ->exists();
                } while ($exists);

                $card->code = $code;
            }

            if (blank($card->member_code)) {
                $card->member_code = $card->code;
            }

            if (blank($card->card_qr_token)) {
                do {
                    $qrToken = 'lc_'.Str::lower(Str::random(32));
                    $qrExists = static::withoutShopScope()
                        ->when($shopId !== null, fn ($q) => $q->where('shop_id', $shopId))
                        ->where('card_qr_token', $qrToken)
                        ->exists();
                } while ($qrExists);

                $card->card_qr_token = $qrToken;
            }

            if ($card->card_issued_at === null) {
                $card->card_issued_at = now();
            }
        });

        static::updating(function (LoyaltyCard $card): void {
            if (is_string($card->telegram_chat_id) && trim($card->telegram_chat_id) === '') {
                $card->telegram_chat_id = null;
            }
            if (is_string($card->phone) && trim($card->phone) === '') {
                $card->phone = null;
            }
            if ($card->isDirty('code') && ! $card->isDirty('member_code')) {
                $card->member_code = $card->code;
            } elseif ($card->isDirty('member_code') && ! $card->isDirty('code')) {
                $card->code = $card->member_code;
            }
        });
    }

    protected function casts(): array
    {
        return [
            'total_visits' => 'integer',
            'total_spent' => 'float',
            'cycle_visits' => 'integer',
            'cycle_spend' => 'float',
            'points_balance' => 'integer',
            'card_issued_at' => 'datetime',
            'card_sent_at' => 'datetime',
            'card_printed_at' => 'datetime',
        ];
    }

    public function visits(): HasMany
    {
        return $this->hasMany(LoyaltyVisit::class, 'loyalty_card_id');
    }

    public function rewards(): HasMany
    {
        return $this->hasMany(LoyaltyReward::class, 'loyalty_card_id');
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(LoyaltyTransaction::class, 'loyalty_card_id');
    }

    public function telegramBindings(): HasMany
    {
        return $this->hasMany(LoyaltyTelegramBinding::class, 'loyalty_card_id');
    }

    public function dispatchLogs(): HasMany
    {
        return $this->hasMany(LoyaltyDispatchLog::class, 'loyalty_card_id');
    }

    public function isRepeatCustomer(): bool
    {
        return (int) $this->total_visits > 0;
    }

    public static function normalizeCode(?string $value): string
    {
        $code = strtoupper(trim((string) $value));
        $code = preg_replace('/^GOODDAY-POINTS:/', '', $code) ?? $code;

        return trim($code);
    }

    public static function extractRawQrToken(?string $value): string
    {
        $raw = trim((string) $value);
        $raw = preg_replace('/^goodday-points:/i', '', $raw) ?? $raw;

        return trim($raw);
    }

    private static function randomCode(): string
    {
        $characters = '';
        $alphabetLength = strlen(self::CODE_ALPHABET);
        for ($index = 0; $index < 6; $index++) {
            $characters .= self::CODE_ALPHABET[random_int(0, $alphabetLength - 1)];
        }

        return $characters;
    }
}
