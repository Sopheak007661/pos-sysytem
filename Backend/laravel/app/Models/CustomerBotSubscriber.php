<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

#[Fillable([
    'shop_id',
    'telegram_chat_id',
    'telegram_username',
    'first_name',
    'last_name',
    'phone',
    'phone_normalized',
    'source',
    'admin_alerted_at',
    'joined_at',
    'last_seen_at',
])]
class CustomerBotSubscriber extends Model
{
    use BelongsToShop;

    protected function casts(): array
    {
        return [
            'admin_alerted_at' => 'datetime',
            'joined_at' => 'datetime',
            'last_seen_at' => 'datetime',
        ];
    }

    public function displayName(): string
    {
        $name = trim(implode(' ', array_filter([$this->first_name, $this->last_name])));
        if ($name !== '') {
            return $name;
        }
        if (filled($this->telegram_username)) {
            return '@'.ltrim((string) $this->telegram_username, '@');
        }

        return 'Customer';
    }

    public static function normalizePhone(?string $phone): string
    {
        $digits = preg_replace('/\D+/', '', (string) $phone) ?? '';
        if ($digits === '') {
            return '';
        }
        // Normalize Cambodia local/international formats to canonical local-leading-0 format when applicable.
        if (str_starts_with($digits, '855') && strlen($digits) >= 10) {
            return '0'.ltrim(substr($digits, 3), '0');
        }
        if (! str_starts_with($digits, '0') && strlen($digits) >= 8 && strlen($digits) <= 9) {
            return '0'.$digits;
        }

        return $digits;
    }

    public function toApiArray(): array
    {
        return [
            'id' => $this->id,
            'shopId' => $this->shop_id,
            'name' => $this->displayName(),
            'telegramUsername' => $this->telegram_username,
            'phone' => $this->phone,
            'hasPhone' => filled($this->phone_normalized),
            'source' => $this->source,
            'joinedAt' => $this->joined_at?->toISOString(),
            'lastSeenAt' => $this->last_seen_at?->toISOString(),
        ];
    }
}
