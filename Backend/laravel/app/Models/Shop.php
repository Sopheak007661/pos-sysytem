<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'slug',
    'name',
    'logo_url',
    'plan',
    'status',
    'expires_at',
    'telegram_chat_id',
    'telegram_bot_token',
    'telegram_bot_username',
    'telegram_bot_id',
    'telegram_bot_enabled',
    'telegram_daily_enabled',
    'allow_online_order',
    'allow_finance_module',
    'allow_staff_management',
    'attendance_location_required',
    'attendance_lat',
    'attendance_lng',
    'attendance_radius_meters',
    'attendance_location_label',
    'require_phone_otp',
    'otp_channel',
    'khqr_config',
    'tax_rate',
    'exchange_rate',
    'loyalty_enabled',
    'customer_bot_token',
    'customer_bot_username',
    'customer_bot_enabled',
    'customer_bot_admin_chat_id',
    'customer_bot_webhook_secret',
])]
class Shop extends Model
{
    public const PLAN_STARTER = 'starter';

    public const PLAN_PRO = 'pro';

    public const STATUS_ACTIVE = 'active';

    public const STATUS_SUSPENDED = 'suspended';

    public const STATUS_EXPIRED = 'expired';

    public const OTP_NONE = 'none';

    public const OTP_SMS = 'sms';

    public const OTP_TELEGRAM = 'telegram';

    /** @var list<string> */
    protected $hidden = [
        'telegram_bot_token',
        'customer_bot_token',
        'customer_bot_webhook_secret',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'telegram_bot_enabled' => 'boolean',
            'telegram_daily_enabled' => 'boolean',
            'allow_online_order' => 'boolean',
            'allow_finance_module' => 'boolean',
            'allow_staff_management' => 'boolean',
            'attendance_location_required' => 'boolean',
            'attendance_lat' => 'float',
            'attendance_lng' => 'float',
            'attendance_radius_meters' => 'integer',
            'require_phone_otp' => 'boolean',
            'khqr_config' => 'array',
            'tax_rate' => 'float',
            'exchange_rate' => 'float',
            'loyalty_enabled' => 'boolean',
            'customer_bot_enabled' => 'boolean',
        ];
    }

    public function decryptedTelegramBotToken(): ?string
    {
        $stored = $this->telegram_bot_token;
        if (blank($stored)) {
            return null;
        }

        try {
            $token = \Illuminate\Support\Facades\Crypt::decryptString((string) $stored);
        } catch (\Throwable) {
            return null;
        }

        $trimmed = trim((string) $token);

        return $trimmed !== '' ? $trimmed : null;
    }

    public function hasTelegramBotToken(): bool
    {
        return filled($this->telegram_bot_token);
    }

    public function decryptedCustomerBotToken(): ?string
    {
        $stored = $this->customer_bot_token;
        if (blank($stored)) {
            return null;
        }
        try {
            $token = trim((string) \Illuminate\Support\Facades\Crypt::decryptString((string) $stored));

            return $token !== '' ? $token : null;
        } catch (\Throwable) {
            return null;
        }
    }

    public function decryptedCustomerBotWebhookSecret(): ?string
    {
        $stored = $this->customer_bot_webhook_secret;
        if (blank($stored)) {
            return null;
        }
        try {
            $secret = trim((string) \Illuminate\Support\Facades\Crypt::decryptString((string) $stored));

            return $secret !== '' ? $secret : null;
        } catch (\Throwable) {
            return null;
        }
    }

    public function hasCustomerBotToken(): bool
    {
        return filled($this->customer_bot_token);
    }

    public function isCustomerBotReady(): bool
    {
        return $this->isPro()
            && (bool) $this->customer_bot_enabled
            && $this->hasCustomerBotToken()
            && filled($this->customer_bot_username);
    }

    public function isTelegramBotReady(): bool
    {
        if (! $this->isPro() || ! $this->telegram_bot_enabled) {
            return false;
        }

        if ($this->hasTelegramBotToken()) {
            return true;
        }

        $platformToken = \Illuminate\Support\Facades\DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value');

        return filled($platformToken) || filled(config('services.telegram.bot_token'));
    }

    public function isExpired(): bool
    {
        if ($this->status === self::STATUS_EXPIRED) {
            return true;
        }

        return $this->expires_at !== null && $this->expires_at->isPast();
    }

    public function isAccessible(): bool
    {
        return $this->status === self::STATUS_ACTIVE && ! $this->isExpired();
    }

    public function isPro(): bool
    {
        return $this->plan === self::PLAN_PRO;
    }

    /** @return list<string> */
    public function permissions(): array
    {
        $starter = [
            'pos',
            'reports',
            'public_menu',
            'menu_crud',
            'slides_crud',
            'promotions_crud',
            'staff_management',
            'loyalty',
        ];

        if ($this->isPro()) {
            $permissions = [
                ...$starter,
                'table_qr_ordering',
                'khqr_auto_verify',
                'telegram_daily_report',
                'stock_alerts',
            ];
            if ((bool) ($this->allow_finance_module ?? false)) {
                $permissions[] = 'finance_module';
            }
            if ((bool) ($this->allow_staff_management ?? false)) {
                $permissions[] = 'staff_attendance_qr';
            }

            return $permissions;
        }

        if ((bool) ($this->allow_finance_module ?? false)) {
            $starter[] = 'finance_module';
        }

        return $starter;
    }

    public function toPublicArray(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'logoUrl' => $this->logo_url,
            'plan' => $this->plan,
            'status' => $this->isExpired() ? self::STATUS_EXPIRED : $this->status,
            'expiresAt' => $this->expires_at?->toISOString(),
            'taxRate' => (float) ($this->tax_rate ?? 10.0),
            'exchangeRate' => (float) ($this->exchange_rate ?? 4000.0),
            'allowOnlineOrder' => $this->isPro() && (bool) $this->allow_online_order,
            'allowFinanceModule' => (bool) ($this->allow_finance_module ?? false),
            'allowStaffManagement' => $this->isPro() && (bool) ($this->allow_staff_management ?? false),
            'requirePhoneOtp' => $this->isPro() && (bool) $this->require_phone_otp,
            'otpChannel' => $this->isPro() ? ($this->otp_channel ?: self::OTP_NONE) : self::OTP_NONE,
            'telegramBotEnabled' => $this->isPro() && (bool) $this->telegram_bot_enabled,
            'telegramBotReady' => $this->isTelegramBotReady(),
            'telegramBotUsername' => $this->isPro() ? ($this->telegram_bot_username ?: null) : null,
            'loyaltyEnabled' => $this->loyalty_enabled === null ? true : (bool) $this->loyalty_enabled,
            'customerBotEnabled' => $this->isPro() && (bool) $this->customer_bot_enabled,
            'customerBotReady' => $this->isCustomerBotReady(),
            'customerBotUsername' => $this->isPro() ? ($this->customer_bot_username ?: null) : null,
        ];
    }

    public function toApiArray(bool $includeSecrets = false): array
    {
        $data = [
            ...$this->toPublicArray(),
            'logo_url' => $this->logo_url,
            'expires_at' => $this->expires_at?->toISOString(),
            'telegramDailyEnabled' => ($includeSecrets || $this->isPro()) && (bool) $this->telegram_daily_enabled,
            'telegram_daily_enabled' => ($includeSecrets || $this->isPro()) && (bool) $this->telegram_daily_enabled,
            'allow_online_order' => $this->isPro() && (bool) $this->allow_online_order,
            'allow_finance_module' => (bool) ($this->allow_finance_module ?? false),
            'allow_staff_management' => $this->isPro() && (bool) ($this->allow_staff_management ?? false),
            'require_phone_otp' => $this->isPro() && (bool) $this->require_phone_otp,
            'otp_channel' => $this->isPro() ? ($this->otp_channel ?: self::OTP_NONE) : self::OTP_NONE,
            'hasTelegramChatId' => filled($this->telegram_chat_id),
            'hasTelegramBotToken' => $this->hasTelegramBotToken(),
            'hasCustomerBotToken' => $this->hasCustomerBotToken(),
            'hasKhqrConfig' => ! empty($this->khqr_config),
            'permissions' => $this->permissions(),
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];

        if ($includeSecrets) {
            $data['telegramBotEnabled'] = (bool) $this->telegram_bot_enabled;
            $data['telegramBotUsername'] = $this->telegram_bot_username ?: null;
            $data['customerBotEnabled'] = (bool) $this->customer_bot_enabled;
            $data['customerBotUsername'] = $this->customer_bot_username ?: null;
            $data['customerBotAdminChatId'] = $this->customer_bot_admin_chat_id ?: null;
            $data['customerBotReady'] = $this->isCustomerBotReady();
            $data['hasCustomerBotWebhookSecret'] = filled($this->customer_bot_webhook_secret);
            $data['telegram_chat_id'] = $this->telegram_chat_id;
            $data['telegramChatId'] = $this->telegram_chat_id;
            $data['telegramBotId'] = $this->telegram_bot_id ?: null;
            $data['telegram_bot_id'] = $this->telegram_bot_id ?: null;
            $data['khqr_config'] = $this->khqr_config;
            $data['khqrConfig'] = $this->khqr_config;
        }

        return $data;
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class, 'shop_id');
    }

    public function orders(): HasMany
    {
        return $this->hasMany(CafeOrder::class, 'shop_id');
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class, 'shop_id');
    }

    public function categories(): HasMany
    {
        return $this->hasMany(Category::class, 'shop_id');
    }

    public function slides(): HasMany
    {
        return $this->hasMany(Slide::class, 'shop_id');
    }

    public function stockItems(): HasMany
    {
        return $this->hasMany(StockItem::class, 'shop_id');
    }

    public function telegramReportLogs(): HasMany
    {
        return $this->hasMany(TelegramReportLog::class, 'shop_id');
    }

    public function staffMembers(): HasMany
    {
        return $this->hasMany(StaffMember::class, 'shop_id');
    }
}
