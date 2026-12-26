<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['shop_id', 'code', 'name', 'phone', 'telegram_chat_id', 'note', 'total_visits', 'total_spent', 'cycle_visits', 'cycle_spend', 'created_by'])]
class LoyaltyCard extends Model
{
    use BelongsToShop;

    private const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    protected $attributes = [
        'total_visits' => 0,
        'total_spent' => 0,
        'cycle_visits' => 0,
        'cycle_spend' => 0,
    ];

    protected static function booted(): void
    {
        static::creating(function (LoyaltyCard $card): void {
            if (! blank($card->code)) {
                return;
            }

            do {
                $code = 'GD-'.self::randomCode();
            } while (static::query()->where('code', $code)->exists());

            $card->code = $code;
        });
    }

    protected function casts(): array
    {
        return [
            'total_visits' => 'integer',
            'total_spent' => 'float',
            'cycle_visits' => 'integer',
            'cycle_spend' => 'float',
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

    public static function normalizeCode(?string $value): string
    {
        $code = strtoupper(trim((string) $value));
        $code = preg_replace('/^GOODDAY-POINTS:/', '', $code) ?? $code;

        return trim($code);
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
