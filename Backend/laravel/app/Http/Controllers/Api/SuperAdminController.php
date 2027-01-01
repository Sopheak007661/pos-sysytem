<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use App\Models\CafeOrder;
use App\Models\CustomerBotSubscriber;
use App\Models\Shop;
use App\Models\TelegramReportLog;
use App\Models\User;
use App\Services\ActivityLogger;
use App\Services\CustomerMenuBotService;
use App\Services\TelegramDailyReportService;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SuperAdminController extends Controller
{
    public function dashboard(): JsonResponse
    {
        $shops = Shop::query()->get();
        $totalShops = $shops->count();
        $activeShops = $shops->filter(fn (Shop $s) => $s->isAccessible())->count();
        $suspendedShops = $shops->where('status', Shop::STATUS_SUSPENDED)->count();
        $expiredShops = $shops->filter(fn (Shop $s) => $s->status !== Shop::STATUS_SUSPENDED && $s->isExpired())->count();
        $expiringSoonShops = $shops->filter(function (Shop $s): bool {
            return $s->isAccessible()
                && $s->expires_at !== null
                && $s->expires_at->isFuture()
                && $s->expires_at->lte(now()->addDays(7));
        })->count();

        $today = now(TelegramDailyReportService::TIMEZONE)->toDateString();
        [$todayStart, $tomorrowStart] = app(CafeTime::class)->utcBoundsForDate($today);

        $ordersToday = app(ShopContext::class)->runWithoutScope(function () use ($todayStart, $tomorrowStart): int {
            return CafeOrder::query()
                ->where('created_at', '>=', $todayStart)
                ->where('created_at', '<', $tomorrowStart)
                ->count();
        });

        $salesTodayUsd = app(ShopContext::class)->runWithoutScope(function () use ($todayStart, $tomorrowStart): float {
            return round((float) CafeOrder::query()
                ->where('created_at', '>=', $todayStart)
                ->where('created_at', '<', $tomorrowStart)
                ->sum('total'), 2);
        });

        return response()->json([
            'totalShops' => $totalShops,
            'activeShops' => $activeShops,
            'suspendedShops' => $suspendedShops,
            'expiredShops' => $expiredShops,
            'expiringSoonShops' => $expiringSoonShops,
            'proShops' => $shops->where('plan', Shop::PLAN_PRO)->count(),
            'starterShops' => $shops->where('plan', Shop::PLAN_STARTER)->count(),
            'ordersToday' => $ordersToday,
            'salesTodayUsd' => $salesTodayUsd,
            'recentTelegramLogs' => TelegramReportLog::query()
                ->with('shop:id,name,slug')
                ->orderByDesc('id')
                ->limit(10)
                ->get()
                ->map(fn (TelegramReportLog $log): array => [
                    'id' => $log->id,
                    'shopId' => $log->shop_id,
                    'shopName' => $log->shop?->name,
                    'shopSlug' => $log->shop?->slug,
                    'reportDate' => $log->report_date?->toDateString(),
                    'status' => $log->status,
                    'error' => $log->error,
                    'sentAt' => $log->sent_at?->toISOString(),
                ]),
        ]);
    }

    public function indexShops(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $plan = trim((string) $request->query('plan', ''));
        $status = trim((string) $request->query('status', ''));

        $shops = Shop::query()
            ->withCount(['users', 'products', 'orders'])
            ->when($search !== '', fn ($q) => $q->where(function ($sub) use ($search) {
                $sub->where('name', 'like', "%{$search}%")
                    ->orWhere('slug', 'like', "%{$search}%");
            }))
            ->when(in_array($plan, [Shop::PLAN_STARTER, Shop::PLAN_PRO], true), fn ($q) => $q->where('plan', $plan))
            ->when(in_array($status, [Shop::STATUS_ACTIVE, Shop::STATUS_SUSPENDED, Shop::STATUS_EXPIRED], true), fn ($q) => $q->where('status', $status))
            ->orderByDesc('id')
            ->get();

        $adminsByShop = User::query()
            ->where('role', 'admin')
            ->whereIn('shop_id', $shops->pluck('id'))
            ->get(['id', 'name', 'email', 'shop_id', 'active'])
            ->groupBy('shop_id');

        return response()->json([
            'data' => $shops->map(function (Shop $shop) use ($adminsByShop): array {
                $primaryAdmin = ($adminsByShop->get($shop->id) ?? collect())->first();

                return [
                    ...$shop->toApiArray(true),
                    'usersCount' => (int) $shop->users_count,
                    'productsCount' => (int) $shop->products_count,
                    'ordersCount' => (int) $shop->orders_count,
                    'primaryAdmin' => $primaryAdmin ? [
                        'id' => $primaryAdmin->id,
                        'name' => $primaryAdmin->name,
                        'email' => $primaryAdmin->email,
                        'active' => (bool) $primaryAdmin->active,
                    ] : null,
                ];
            })->values(),
        ]);
    }

    public function storeShop(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['nullable', 'string', 'max:100', 'regex:/^[a-z0-9-]+$/', 'unique:shops,slug'],
            'logoUrl' => ['nullable', 'string', 'max:500'],
            'plan' => ['required', Rule::in([Shop::PLAN_STARTER, Shop::PLAN_PRO])],
            'status' => ['sometimes', Rule::in([Shop::STATUS_ACTIVE, Shop::STATUS_SUSPENDED, Shop::STATUS_EXPIRED])],
            'expiresAt' => ['nullable', 'date'],
            'telegramChatId' => ['nullable', 'string', 'max:80'],
            'telegramBotToken' => ['nullable', 'string', 'max:255'],
            'telegramBotUsername' => ['nullable', 'string', 'max:64'],
            'telegramBotId' => ['nullable', 'string', 'max:64'],
            'telegramBotEnabled' => ['sometimes', 'boolean'],
            'telegramDailyEnabled' => ['sometimes', 'boolean'],
            'allowOnlineOrder' => ['sometimes', 'boolean'],
            'allowFinanceModule' => ['sometimes', 'boolean'],
            'allowStaffManagement' => ['sometimes', 'boolean'],
            'requirePhoneOtp' => ['sometimes', 'boolean'],
            'otpChannel' => ['sometimes', Rule::in([Shop::OTP_NONE, Shop::OTP_SMS, Shop::OTP_TELEGRAM])],
            'taxRate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'exchangeRate' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
            'khqrConfig' => ['nullable', 'array'],
            // Initial shop admin created in one flow
            'adminName' => ['required', 'string', 'max:80'],
            'adminEmail' => ['required', 'email', 'max:255', 'unique:users,email'],
            'adminPassword' => ['required', 'string', 'min:6'],
        ]);

        $isProPlan = $data['plan'] === Shop::PLAN_PRO;
        if ($isProPlan && (bool) ($data['requirePhoneOtp'] ?? false) && ($data['otpChannel'] ?? Shop::OTP_NONE) === Shop::OTP_NONE) {
            return response()->json([
                'message' => 'Select an OTP delivery channel (SMS or Telegram) when phone OTP verification is enabled.',
                'code' => 'OTP_CHANNEL_REQUIRED',
            ], 422);
        }

        $slug = filled($data['slug'] ?? null)
            ? Str::lower($data['slug'])
            : Str::slug($data['name']);
        if ($slug === '') {
            $slug = 'shop-'.Str::lower(Str::random(6));
        }
        $baseSlug = $slug;
        $counter = 2;
        while (Shop::query()->where('slug', $slug)->exists()) {
            $slug = $baseSlug.'-'.$counter++;
        }

        $result = DB::transaction(function () use ($data, $slug, $isProPlan): array {
            $rawLogo = trim((string) ($data['logoUrl'] ?? ''));
            $safeLogo = ($rawLogo !== '' && (str_starts_with($rawLogo, '/storage/') || (preg_match('#^https?://#i', $rawLogo) && filter_var($rawLogo, FILTER_VALIDATE_URL)))) ? $rawLogo : null;
            $botToken = trim((string) ($data['telegramBotToken'] ?? ''));
            $botUsername = ltrim(trim((string) ($data['telegramBotUsername'] ?? '')), '@');
            $shop = Shop::query()->create([
                'slug' => $slug,
                'name' => $data['name'],
                'logo_url' => $safeLogo,
                'plan' => $data['plan'],
                'status' => $data['status'] ?? Shop::STATUS_ACTIVE,
                'expires_at' => $data['expiresAt'] ?? null,
                'telegram_chat_id' => $data['telegramChatId'] ?? null,
                'telegram_bot_token' => $botToken !== '' ? Crypt::encryptString($botToken) : null,
                'telegram_bot_username' => $botUsername !== '' ? $botUsername : null,
                'telegram_bot_id' => filled($data['telegramBotId'] ?? null) ? trim((string) $data['telegramBotId']) : null,
                'telegram_bot_enabled' => $isProPlan && (bool) ($data['telegramBotEnabled'] ?? false),
                'telegram_daily_enabled' => $isProPlan && (bool) ($data['telegramDailyEnabled'] ?? false),
                'allow_online_order' => $isProPlan && (bool) ($data['allowOnlineOrder'] ?? false),
                'allow_finance_module' => (bool) ($data['allowFinanceModule'] ?? false),
                'allow_staff_management' => $isProPlan && (bool) ($data['allowStaffManagement'] ?? false),
                'require_phone_otp' => $isProPlan && (bool) ($data['requirePhoneOtp'] ?? false),
                'otp_channel' => $isProPlan ? ($data['otpChannel'] ?? Shop::OTP_NONE) : Shop::OTP_NONE,
                'tax_rate' => $data['taxRate'] ?? 10.0,
                'exchange_rate' => $data['exchangeRate'] ?? 4000.0,
                'khqr_config' => $data['khqrConfig'] ?? null,
            ]);

            $admin = User::query()->create([
                'name' => $data['adminName'],
                'email' => $data['adminEmail'],
                'password' => $data['adminPassword'],
                'role' => 'admin',
                'shop_id' => $shop->id,
                'active' => true,
            ]);

            return ['shop' => $shop, 'admin' => $admin];
        });

        ActivityLogger::record('super_admin_created_shop', $request->user(), 'shop', $result['shop']->id, [
            'slug' => $result['shop']->slug,
            'plan' => $result['shop']->plan,
            'adminEmail' => $result['admin']->email,
        ], $request, (int) $result['shop']->id);

        return response()->json([
            'shop' => $result['shop']->toApiArray(true),
            'admin' => app(AuthController::class)->userData($result['admin']),
        ], 201);
    }

    public function updateShop(Request $request, Shop $shop): JsonResponse
    {
        $normalizedInput = [];
        if ($request->has('adminEmail') && is_string($request->input('adminEmail'))) {
            $trimmedEmail = Str::lower(trim($request->input('adminEmail')));
            $normalizedInput['adminEmail'] = $trimmedEmail === '' ? null : $trimmedEmail;
        }
        if ($request->has('adminPassword') && is_string($request->input('adminPassword')) && $request->input('adminPassword') === '') {
            $normalizedInput['adminPassword'] = null;
        }
        if ($request->has('adminName') && is_string($request->input('adminName'))) {
            $trimmedName = trim($request->input('adminName'));
            $normalizedInput['adminName'] = $trimmedName === '' ? null : $trimmedName;
        }
        if ($normalizedInput !== []) {
            $request->merge($normalizedInput);
        }

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'slug' => ['sometimes', 'required', 'string', 'max:100', 'regex:/^[a-z0-9-]+$/', Rule::unique('shops', 'slug')->ignore($shop->id)],
            'logoUrl' => ['nullable', 'string', 'max:500'],
            'plan' => ['sometimes', 'required', Rule::in([Shop::PLAN_STARTER, Shop::PLAN_PRO])],
            'status' => ['sometimes', 'required', Rule::in([Shop::STATUS_ACTIVE, Shop::STATUS_SUSPENDED, Shop::STATUS_EXPIRED])],
            'expiresAt' => ['nullable', 'date'],
            'telegramChatId' => ['nullable', 'string', 'max:80'],
            'telegramBotToken' => ['nullable', 'string', 'max:255'],
            'clearTelegramBotToken' => ['sometimes', 'boolean'],
            'telegramBotUsername' => ['nullable', 'string', 'max:64'],
            'telegramBotId' => ['nullable', 'string', 'max:64'],
            'telegramBotEnabled' => ['sometimes', 'boolean'],
            'telegramDailyEnabled' => ['sometimes', 'boolean'],
            'allowOnlineOrder' => ['sometimes', 'boolean'],
            'allowFinanceModule' => ['sometimes', 'boolean'],
            'allowStaffManagement' => ['sometimes', 'boolean'],
            'requirePhoneOtp' => ['sometimes', 'boolean'],
            'otpChannel' => ['sometimes', Rule::in([Shop::OTP_NONE, Shop::OTP_SMS, Shop::OTP_TELEGRAM])],
            'taxRate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'exchangeRate' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
            'khqrConfig' => ['nullable', 'array'],
            'adminId' => ['nullable', 'integer'],
            'adminName' => ['nullable', 'string', 'max:80'],
            'adminEmail' => ['nullable', 'email', 'max:255'],
            'adminPassword' => ['nullable', 'string', 'min:6'],
            'adminActive' => ['sometimes', 'boolean'],
        ]);

        $nextPlan = (string) ($data['plan'] ?? $shop->plan);
        $isProPlan = $nextPlan === Shop::PLAN_PRO;
        $nextRequireOtp = array_key_exists('requirePhoneOtp', $data)
            ? (bool) $data['requirePhoneOtp']
            : (bool) $shop->require_phone_otp;
        $nextOtpChannel = array_key_exists('otpChannel', $data)
            ? (string) $data['otpChannel']
            : (string) ($shop->otp_channel ?: Shop::OTP_NONE);
        if ($isProPlan && $nextRequireOtp && $nextOtpChannel === Shop::OTP_NONE) {
            return response()->json([
                'message' => 'Select an OTP delivery channel (SMS or Telegram) when phone OTP verification is enabled.',
                'code' => 'OTP_CHANNEL_REQUIRED',
            ], 422);
        }

        // Resolve target admin strictly within this shop and with role = 'admin' (never super_admin or other tenants).
        $adminQuery = User::query()
            ->where('shop_id', $shop->id)
            ->where('role', 'admin');

        $targetAdmin = null;
        if (array_key_exists('adminId', $data) && $data['adminId'] !== null) {
            $targetAdmin = (clone $adminQuery)->where('id', (int) $data['adminId'])->first();
            if (! $targetAdmin) {
                return response()->json([
                    'message' => 'Selected admin account does not belong to this shop.',
                ], 422);
            }
        } elseif (
            array_key_exists('adminName', $data)
            || array_key_exists('adminEmail', $data)
            || array_key_exists('adminPassword', $data)
            || array_key_exists('adminActive', $data)
        ) {
            $targetAdmin = (clone $adminQuery)->orderBy('id')->first();
        }

        $wantsAdminCreate = $targetAdmin === null
            && (filled($data['adminEmail'] ?? null) || filled($data['adminPassword'] ?? null));

        if ($targetAdmin !== null && array_key_exists('adminEmail', $data) && filled($data['adminEmail'])) {
            $request->validate([
                'adminEmail' => [Rule::unique('users', 'email')->ignore($targetAdmin->id)],
            ]);
        }

        if ($wantsAdminCreate) {
            $request->validate([
                'adminEmail' => ['required', 'email', 'max:255', 'unique:users,email'],
                'adminPassword' => ['required', 'string', 'min:6'],
            ]);
        }

        $updates = [];
        $map = [
            'name' => 'name',
            'slug' => 'slug',
            'plan' => 'plan',
            'status' => 'status',
            'expiresAt' => 'expires_at',
            'telegramChatId' => 'telegram_chat_id',
            'telegramBotEnabled' => 'telegram_bot_enabled',
            'telegramDailyEnabled' => 'telegram_daily_enabled',
            'allowOnlineOrder' => 'allow_online_order',
            'allowFinanceModule' => 'allow_finance_module',
            'allowStaffManagement' => 'allow_staff_management',
            'requirePhoneOtp' => 'require_phone_otp',
            'otpChannel' => 'otp_channel',
            'taxRate' => 'tax_rate',
            'exchangeRate' => 'exchange_rate',
            'khqrConfig' => 'khqr_config',
        ];

        foreach ($map as $inputKey => $column) {
            if (array_key_exists($inputKey, $data)) {
                $updates[$column] = $data[$inputKey];
            }
        }
        if (! $isProPlan) {
            $updates['allow_online_order'] = false;
            $updates['allow_staff_management'] = false;
            $updates['require_phone_otp'] = false;
            $updates['otp_channel'] = Shop::OTP_NONE;
            $updates['telegram_bot_enabled'] = false;
            $updates['telegram_daily_enabled'] = false;
            $updates['customer_bot_enabled'] = false;
        }
        if (array_key_exists('logoUrl', $data)) {
            $rawLogo = trim((string) ($data['logoUrl'] ?? ''));
            if ($rawLogo === '') {
                $updates['logo_url'] = null;
            } elseif (str_starts_with($rawLogo, '/storage/') || (preg_match('#^https?://#i', $rawLogo) && filter_var($rawLogo, FILTER_VALIDATE_URL))) {
                $updates['logo_url'] = $rawLogo;
            } else {
                return response()->json(['message' => 'Logo URL must start with http:// or https://.'], 422);
            }
        }
        if (array_key_exists('telegramBotUsername', $data)) {
            $cleanedUser = ltrim(trim((string) ($data['telegramBotUsername'] ?? '')), '@');
            $updates['telegram_bot_username'] = $cleanedUser !== '' ? $cleanedUser : null;
        }
        if (array_key_exists('telegramBotId', $data)) {
            $cleanedId = trim((string) ($data['telegramBotId'] ?? ''));
            $updates['telegram_bot_id'] = $cleanedId !== '' ? $cleanedId : null;
        }
        if ((bool) ($data['clearTelegramBotToken'] ?? false)) {
            $updates['telegram_bot_token'] = null;
        } elseif (filled($data['telegramBotToken'] ?? null)) {
            $updates['telegram_bot_token'] = Crypt::encryptString(trim((string) $data['telegramBotToken']));
        }

        $adminMeta = [
            'adminUpdated' => false,
            'adminCreated' => false,
            'adminPasswordReset' => false,
        ];

        $savedAdmin = DB::transaction(function () use ($shop, $updates, $targetAdmin, $wantsAdminCreate, $data, &$adminMeta): ?User {
            if ($updates !== []) {
                $shop->update($updates);
            }

            $admin = $targetAdmin;
            if ($admin !== null) {
                $adminUpdates = [];
                if (array_key_exists('adminName', $data) && filled($data['adminName'])) {
                    $adminUpdates['name'] = $data['adminName'];
                }
                if (array_key_exists('adminEmail', $data) && filled($data['adminEmail'])) {
                    $adminUpdates['email'] = $data['adminEmail'];
                }
                if (array_key_exists('adminPassword', $data) && filled($data['adminPassword'])) {
                    $adminUpdates['password'] = $data['adminPassword'];
                    $adminMeta['adminPasswordReset'] = true;
                }
                if (array_key_exists('adminActive', $data)) {
                    $adminUpdates['active'] = (bool) $data['adminActive'];
                }

                if ($adminUpdates !== []) {
                    $admin->update($adminUpdates);
                    $adminMeta['adminUpdated'] = true;

                    // Revoke existing tokens when password is reset or admin account is disabled.
                    if ($adminMeta['adminPasswordReset'] || (array_key_exists('active', $adminUpdates) && ! $adminUpdates['active'])) {
                        $admin->tokens()->delete();
                    }
                }
            } elseif ($wantsAdminCreate) {
                $admin = User::query()->create([
                    'name' => filled($data['adminName'] ?? null) ? $data['adminName'] : ($shop->name.' Admin'),
                    'email' => $data['adminEmail'],
                    'password' => $data['adminPassword'],
                    'role' => 'admin',
                    'shop_id' => $shop->id,
                    'active' => array_key_exists('adminActive', $data) ? (bool) $data['adminActive'] : true,
                ]);
                $adminMeta['adminCreated'] = true;
            }

            // If suspended or expired, immediately revoke all shop users' tokens.
            if (isset($updates['status']) && $updates['status'] !== Shop::STATUS_ACTIVE) {
                $userIds = User::query()->where('shop_id', $shop->id)->pluck('id');
                if ($userIds->isNotEmpty()) {
                    DB::table('personal_access_tokens')
                        ->where('tokenable_type', User::class)
                        ->whereIn('tokenable_id', $userIds)
                        ->delete();
                }
            }

            return $admin?->refresh();
        });

        ActivityLogger::record('super_admin_updated_shop', $request->user(), 'shop', $shop->id, [
            'changed' => array_keys($updates),
            'plan' => $shop->plan,
            'status' => $shop->status,
            ...$adminMeta,
        ], $request, (int) $shop->id);

        return response()->json([
            'shop' => $shop->refresh()->toApiArray(true),
            'primaryAdmin' => $savedAdmin ? [
                'id' => $savedAdmin->id,
                'name' => $savedAdmin->name,
                'email' => $savedAdmin->email,
                'active' => (bool) $savedAdmin->active,
            ] : null,
        ]);
    }

    public function toggleFinanceModule(Request $request, Shop $shop): JsonResponse
    {
        $data = $request->validate([
            'allowFinanceModule' => ['required', 'boolean'],
        ]);

        $enabled = (bool) $data['allowFinanceModule'];
        $shop->update(['allow_finance_module' => $enabled]);

        ActivityLogger::record('super_admin_toggled_finance_module', $request->user(), 'shop', $shop->id, [
            'allowFinanceModule' => $enabled,
        ], $request, (int) $shop->id);

        return response()->json([
            'shop' => $shop->refresh()->toApiArray(true),
            'allowFinanceModule' => $enabled,
        ]);
    }

    public function toggleStaffManagement(Request $request, Shop $shop): JsonResponse
    {
        $data = $request->validate([
            'allowStaffManagement' => ['required', 'boolean'],
        ]);

        $enabled = (bool) $data['allowStaffManagement'];
        if ($enabled && ! $shop->isPro()) {
            return response()->json([
                'message' => 'Staff management and QR attendance are available for Pro shops only.',
                'code' => 'STAFF_PRO_REQUIRED',
            ], 422);
        }

        $shop->update(['allow_staff_management' => $shop->isPro() && $enabled]);

        ActivityLogger::record('super_admin_toggled_staff_management', $request->user(), 'shop', $shop->id, [
            'allowStaffManagement' => $shop->isPro() && $enabled,
        ], $request, (int) $shop->id);

        return response()->json([
            'shop' => $shop->refresh()->toApiArray(true),
            'allowStaffManagement' => $shop->isPro() && $enabled,
        ]);
    }

    public function deleteShop(Request $request, Shop $shop): JsonResponse
    {
        // Soft-disable / suspend safely rather than wiping historical orders accidentally.
        $shop->update(['status' => Shop::STATUS_SUSPENDED]);
        $userIds = User::query()->where('shop_id', $shop->id)->pluck('id');
        if ($userIds->isNotEmpty()) {
            DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->whereIn('tokenable_id', $userIds)
                ->delete();
        }

        ActivityLogger::record('super_admin_suspended_shop', $request->user(), 'shop', $shop->id, [
            'slug' => $shop->slug,
        ], $request, (int) $shop->id);

        return response()->json(['message' => 'Shop suspended and active staff sessions revoked.', 'shop' => $shop->refresh()->toApiArray(true)]);
    }

    public function clearShopLogins(Request $request, Shop $shop): JsonResponse
    {
        $userIds = User::query()
            ->where('shop_id', $shop->id)
            ->where('role', '!=', 'super_admin')
            ->pluck('id');

        $revokedSessions = 0;
        if ($userIds->isNotEmpty()) {
            $revokedSessions = DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->whereIn('tokenable_id', $userIds)
                ->delete();
        }

        ActivityLogger::record('super_admin_cleared_logins', $request->user(), 'shop', $shop->id, [
            'slug' => $shop->slug,
            'affectedUsers' => $userIds->count(),
            'revokedSessions' => $revokedSessions,
        ], $request, (int) $shop->id);

        return response()->json([
            'message' => 'Active logins cleared. Users in this shop must sign in again.',
            'shopId' => $shop->id,
            'shopName' => $shop->name,
            'affectedUsers' => $userIds->count(),
            'revokedSessions' => $revokedSessions,
        ]);
    }

    public function clearAllLogins(Request $request): JsonResponse
    {
        $currentTokenId = $request->user()?->currentAccessToken()?->id;

        $userIds = User::query()
            ->where('role', '!=', 'super_admin')
            ->pluck('id');

        $revokedSessions = 0;
        if ($userIds->isNotEmpty()) {
            $revokedSessions = DB::table('personal_access_tokens')
                ->where('tokenable_type', User::class)
                ->whereIn('tokenable_id', $userIds)
                ->when($currentTokenId !== null, fn ($q) => $q->where('id', '!=', $currentTokenId))
                ->delete();
        }

        ActivityLogger::record('super_admin_cleared_all_logins', $request->user(), 'platform', null, [
            'affectedUsers' => $userIds->count(),
            'revokedSessions' => $revokedSessions,
        ], $request);

        return response()->json([
            'message' => 'All shop logins cleared. All shop users must sign in again.',
            'affectedUsers' => $userIds->count(),
            'revokedSessions' => $revokedSessions,
        ]);
    }

    public function testTelegramReport(Request $request, Shop $shop, TelegramDailyReportService $service): JsonResponse
    {
        $data = $request->validate([
            'startDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'endDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'language' => ['sometimes', 'nullable', 'in:km,en'],
        ]);
        $lang = TelegramDailyReportService::resolveLanguage($request, $data['language'] ?? null);
        TelegramDailyReportService::rememberLanguage($lang);
        $startDate = $data['startDate'] ?? null;
        $endDate = $data['endDate'] ?? $startDate;
        $log = $service->sendForShop($shop, $startDate, $endDate, $lang);

        ActivityLogger::record('super_admin_test_telegram', $request->user(), 'shop', $shop->id, [
            'status' => $log->status,
            'format' => 'pdf',
            'language' => $lang,
            'error' => $log->error,
        ], $request, (int) $shop->id);

        $statusCode = $log->status === 'sent' ? 200 : 422;

        return response()->json([
            'status' => $log->status,
            'format' => 'pdf',
            'language' => $lang,
            'error' => $log->error,
            'sentAt' => $log->sent_at?->toISOString(),
            'summary' => $log->payload_summary,
        ], $statusCode);
    }

    public function downloadShopReportPdf(Request $request, Shop $shop, TelegramDailyReportService $service): \Illuminate\Http\Response
    {
        $data = $request->validate([
            'startDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'endDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'language' => ['sometimes', 'nullable', 'in:km,en'],
        ]);
        $lang = TelegramDailyReportService::resolveLanguage($request, $data['language'] ?? null);
        $summary = $service->buildSummary($shop, $data['startDate'] ?? null, $data['endDate'] ?? null, $lang);
        $pdf = $service->buildPdf($summary);
        $filename = $service->pdfFilename($summary);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            'Cache-Control' => 'no-store, no-cache, must-revalidate',
        ]);
    }

    public function telegramLogs(Request $request): JsonResponse
    {
        $shopId = $request->query('shopId');

        $logs = TelegramReportLog::query()
            ->with('shop:id,name,slug')
            ->when(is_numeric($shopId), fn ($q) => $q->where('shop_id', (int) $shopId))
            ->orderByDesc('id')
            ->limit(100)
            ->get()
            ->map(fn (TelegramReportLog $log): array => [
                'id' => $log->id,
                'shopId' => $log->shop_id,
                'shopName' => $log->shop?->name,
                'shopSlug' => $log->shop?->slug,
                'reportDate' => $log->report_date?->toDateString(),
                'status' => $log->status,
                'error' => $log->error,
                'summary' => $log->payload_summary,
                'sentAt' => $log->sent_at?->toISOString(),
            ]);

        return response()->json(['data' => $logs]);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'shopId' => ['nullable', 'string', 'max:20'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'scope' => ['nullable', Rule::in(['all', 'login', 'login_success', 'login_error'])],
            'limit' => ['nullable', 'integer', 'min:1', 'max:2000'],
        ]);

        $loginSuccessActions = ['login_success'];
        $loginErrorActions = ['login_failed', 'login_blocked_disabled', 'login_blocked_shop_inactive'];
        $allLoginActions = [...$loginSuccessActions, ...$loginErrorActions];

        $shopFilter = trim((string) ($filters['shopId'] ?? ''));
        $fromDate = $filters['from'] ?? null;
        $toDate = $filters['to'] ?? null;
        $scope = $filters['scope'] ?? 'all';
        $cafeTime = app(CafeTime::class);

        // Build base query scoped by shop and date range (parameterized via Eloquent).
        $baseQuery = ActivityLog::query()
            ->when($shopFilter === 'platform', fn ($q) => $q->whereNull('shop_id'))
            ->when($shopFilter !== '' && $shopFilter !== 'platform' && ctype_digit($shopFilter), fn ($q) => $q->where('shop_id', (int) $shopFilter))
            ->when($fromDate !== null, function ($q) use ($cafeTime, $fromDate): void {
                [$startUtc] = $cafeTime->utcBoundsForDate($fromDate);
                $q->where('created_at', '>=', $startUtc);
            })
            ->when($toDate !== null, function ($q) use ($cafeTime, $toDate): void {
                [, $endUtc] = $cafeTime->utcBoundsForDate($toDate);
                $q->where('created_at', '<', $endUtc);
            });

        $totalAllInRange = (clone $baseQuery)->count();
        $successLogins = (clone $baseQuery)->whereIn('action', $loginSuccessActions)->count();
        $errorLogins = (clone $baseQuery)->whereIn('action', $loginErrorActions)->count();
        $totalLogins = $successLogins + $errorLogins;

        $scopedQuery = (clone $baseQuery)
            ->when($scope === 'login', fn ($q) => $q->whereIn('action', $allLoginActions))
            ->when($scope === 'login_success', fn ($q) => $q->whereIn('action', $loginSuccessActions))
            ->when($scope === 'login_error', fn ($q) => $q->whereIn('action', $loginErrorActions));

        $filteredTotal = (clone $scopedQuery)->count();
        $defaultLimit = ($fromDate !== null || $toDate !== null) ? 500 : 200;
        $limit = (int) ($filters['limit'] ?? $defaultLimit);

        $logs = $scopedQuery
            ->with(['actor:id,name,email,role', 'shop:id,name,slug'])
            ->orderByDesc('id')
            ->limit($limit)
            ->get()
            ->map(function (ActivityLog $log) use ($loginErrorActions, $loginSuccessActions): array {
                $isError = in_array($log->action, $loginErrorActions, true);
                $isSuccess = in_array($log->action, $loginSuccessActions, true);
                $meta = is_array($log->metadata) ? $log->metadata : [];

                return [
                    'id' => $log->id,
                    'shopId' => $log->shop_id,
                    'shopName' => $log->shop?->name,
                    'action' => $log->action,
                    'role' => $log->role,
                    'actorName' => $log->actor?->name,
                    'actorEmail' => $log->actor?->email,
                    'attemptedEmail' => isset($meta['email']) && is_string($meta['email']) ? $meta['email'] : null,
                    'targetType' => $log->target_type,
                    'targetId' => $log->target_id,
                    'metadata' => $meta,
                    'ipAddress' => $log->ip_address,
                    'isError' => $isError,
                    'isLoginSuccess' => $isSuccess,
                    'createdAt' => $log->created_at?->toISOString(),
                ];
            });

        return response()->json([
            'data' => $logs,
            'summary' => [
                'totalRecords' => $filteredTotal,
                'totalAllEvents' => $totalAllInRange,
                'totalLogins' => $totalLogins,
                'successLogins' => $successLogins,
                'errorLogins' => $errorLogins,
                'otherEvents' => max(0, $totalAllInRange - $totalLogins),
                'limit' => $limit,
                'truncated' => $filteredTotal > $logs->count(),
            ],
        ]);
    }

    public function uploadShopLogo(Request $request, Shop $shop): JsonResponse
    {
        $request->validate([
            'logo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        $oldUrl = $shop->logo_url;
        $path = $request->file('logo')->store('shops', 'public');
        if (! $path) {
            return response()->json(['message' => 'Unable to save the shop logo.'], 500);
        }

        $shop->logo_url = '/storage/'.ltrim($path, '/');
        $shop->save();

        if ($oldUrl && str_starts_with($oldUrl, '/storage/')) {
            Storage::disk('public')->delete(ltrim(substr($oldUrl, strlen('/storage/')), '/'));
        }

        ActivityLogger::record('super_admin_uploaded_shop_logo', $request->user(), 'shop', $shop->id, [], $request, (int) $shop->id);

        return response()->json(['shop' => $shop->refresh()->toApiArray(true)]);
    }

    public function deleteShopLogo(Request $request, Shop $shop): JsonResponse
    {
        $oldUrl = $shop->logo_url;
        $shop->logo_url = null;
        $shop->save();

        if ($oldUrl && str_starts_with($oldUrl, '/storage/')) {
            Storage::disk('public')->delete(ltrim(substr($oldUrl, strlen('/storage/')), '/'));
        }

        ActivityLogger::record('super_admin_deleted_shop_logo', $request->user(), 'shop', $shop->id, [], $request, (int) $shop->id);

        return response()->json(['shop' => $shop->refresh()->toApiArray(true)]);
    }

    public function indexBots(): JsonResponse
    {
        $shops = Shop::query()->orderByDesc('id')->get();
        $platformConfigured = filled(DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value'))
            || filled(config('services.telegram.bot_token'));
        $subscriberCounts = CustomerBotSubscriber::withoutShopScope()
            ->select('shop_id', DB::raw('COUNT(*) as total'))
            ->groupBy('shop_id')
            ->pluck('total', 'shop_id');
        $menuUrls = DB::table('settings')
            ->where('key', 'like', 'customer_menu_base_url_%')
            ->pluck('value', 'key');

        return response()->json([
            'platformBot' => [
                'configured' => $platformConfigured,
                'hasCustomToken' => filled(DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value')),
                'botUsername' => (string) (DB::table('settings')->where('key', 'platform_telegram_bot_username')->value('value') ?? ''),
                'botId' => (string) (DB::table('settings')->where('key', 'platform_telegram_bot_id')->value('value') ?? ''),
            ],
            'data' => $shops->map(function (Shop $shop) use ($subscriberCounts, $menuUrls): array {
                $row = $shop->toApiArray(true);
                $row['customerBotSubscribersCount'] = (int) ($subscriberCounts[$shop->id] ?? 0);
                $row['customerBotMenuBaseUrl'] = (string) ($menuUrls["customer_menu_base_url_{$shop->id}"] ?? '');

                return $row;
            })->values(),
        ]);
    }

    public function saveShopBot(Request $request, Shop $shop): JsonResponse
    {
        $data = $request->validate([
            'telegramBotToken' => ['nullable', 'string', 'max:255'],
            'clearTelegramBotToken' => ['sometimes', 'boolean'],
            'telegramBotUsername' => ['nullable', 'string', 'max:64'],
            'telegramBotId' => ['nullable', 'string', 'max:64'],
            'telegramChatId' => ['nullable', 'string', 'max:80'],
            'telegramBotEnabled' => ['sometimes', 'boolean'],
            'telegramDailyEnabled' => ['sometimes', 'boolean'],
            'customerBotToken' => ['nullable', 'string', 'max:255'],
            'clearCustomerBotToken' => ['sometimes', 'boolean'],
            'customerBotUsername' => ['nullable', 'string', 'max:64'],
            'customerBotAdminChatId' => ['nullable', 'string', 'max:80'],
            'customerBotEnabled' => ['sometimes', 'boolean'],
            'customerBotMenuBaseUrl' => ['nullable', 'string', 'max:255'],
        ]);

        $wantsEnableAnyBot = (bool) ($data['telegramBotEnabled'] ?? false)
            || (bool) ($data['telegramDailyEnabled'] ?? false)
            || (bool) ($data['customerBotEnabled'] ?? false);
        if (! $shop->isPro() && $wantsEnableAnyBot) {
            return response()->json([
                'message' => 'Telegram bots require the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }

        $updates = [];
        if (array_key_exists('telegramBotUsername', $data)) {
            $cleaned = ltrim(trim((string) ($data['telegramBotUsername'] ?? '')), '@');
            $updates['telegram_bot_username'] = $cleaned !== '' ? $cleaned : null;
        }
        if (array_key_exists('telegramBotId', $data)) {
            $cleaned = trim((string) ($data['telegramBotId'] ?? ''));
            $updates['telegram_bot_id'] = $cleaned !== '' ? $cleaned : null;
        }
        if (array_key_exists('telegramChatId', $data)) {
            $cleaned = trim((string) ($data['telegramChatId'] ?? ''));
            $updates['telegram_chat_id'] = $cleaned !== '' ? $cleaned : null;
        }
        if (array_key_exists('telegramBotEnabled', $data)) {
            $updates['telegram_bot_enabled'] = $shop->isPro() && (bool) $data['telegramBotEnabled'];
        }
        if (array_key_exists('telegramDailyEnabled', $data)) {
            $updates['telegram_daily_enabled'] = $shop->isPro() && (bool) $data['telegramDailyEnabled'];
        }
        if ((bool) ($data['clearTelegramBotToken'] ?? false)) {
            $updates['telegram_bot_token'] = null;
        } elseif (filled($data['telegramBotToken'] ?? null)) {
            $updates['telegram_bot_token'] = Crypt::encryptString(trim((string) $data['telegramBotToken']));
        }

        if (array_key_exists('customerBotUsername', $data)) {
            $cleanCustomer = ltrim(trim((string) ($data['customerBotUsername'] ?? '')), '@');
            $cleanCustomer = preg_replace('/^https?:\/\/t\.me\//i', '', $cleanCustomer) ?? $cleanCustomer;
            $cleanCustomer = preg_replace('/[\/?#].*$/', '', $cleanCustomer) ?? $cleanCustomer;
            $updates['customer_bot_username'] = $cleanCustomer !== '' ? $cleanCustomer : null;
        }
        if (array_key_exists('customerBotAdminChatId', $data)) {
            $adminChatId = trim((string) ($data['customerBotAdminChatId'] ?? ''));
            $updates['customer_bot_admin_chat_id'] = $adminChatId !== '' ? $adminChatId : null;
        }
        if (array_key_exists('customerBotEnabled', $data)) {
            $updates['customer_bot_enabled'] = $shop->isPro() && (bool) $data['customerBotEnabled'];
        }
        if ((bool) ($data['clearCustomerBotToken'] ?? false)) {
            $updates['customer_bot_token'] = null;
            $updates['customer_bot_webhook_secret'] = null;
            $updates['customer_bot_enabled'] = false;
        } elseif (filled($data['customerBotToken'] ?? null)) {
            $updates['customer_bot_token'] = Crypt::encryptString(trim((string) $data['customerBotToken']));
        }

        if (array_key_exists('customerBotMenuBaseUrl', $data)) {
            $this->saveShopCustomerMenuBaseUrl($shop, (string) ($data['customerBotMenuBaseUrl'] ?? ''));
        }

        if ($updates !== []) {
            $shop->forceFill($updates)->save();
            ActivityLogger::record('super_admin_updated_shop_bot', $request->user(), 'shop', $shop->id, [
                'changed' => array_keys($updates),
            ], $request, (int) $shop->id);
        }

        $refreshed = $shop->refresh();
        $payload = $refreshed->toApiArray(true);
        $payload['customerBotSubscribersCount'] = CustomerBotSubscriber::withoutShopScope()->where('shop_id', $refreshed->id)->count();
        $payload['customerBotMenuBaseUrl'] = (string) (DB::table('settings')->where('key', "customer_menu_base_url_{$refreshed->id}")->value('value') ?? '');

        return response()->json(['shop' => $payload]);
    }

    public function verifyShopBot(Request $request, Shop $shop): JsonResponse
    {
        $token = $shop->decryptedTelegramBotToken();
        if (! $token) {
            $platformStored = DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value');
            if (filled($platformStored)) {
                try {
                    $token = trim((string) Crypt::decryptString((string) $platformStored));
                } catch (\Throwable) {
                    $token = null;
                }
            }
        }
        if (! $token) {
            $envToken = trim((string) config('services.telegram.bot_token', ''));
            $token = $envToken !== '' ? $envToken : null;
        }
        if (! $token) {
            return response()->json(['message' => 'No Telegram bot token is configured for this shop or platform default.'], 422);
        }

        try {
            $response = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getMe");
        } catch (\Throwable) {
            return response()->json(['message' => 'Could not connect to Telegram API.'], 502);
        }

        if (! $response->successful() || ! $response->json('ok')) {
            return response()->json([
                'message' => mb_substr((string) ($response->json('description') ?: 'Telegram rejected the bot token.'), 0, 240),
            ], 422);
        }

        $username = (string) ($response->json('result.username') ?? '');
        $botId = (string) ($response->json('result.id') ?? '');
        $updates = [];
        if ($username !== '') {
            $updates['telegram_bot_username'] = $username;
        }
        if ($botId !== '') {
            $updates['telegram_bot_id'] = $botId;
        }
        if ($updates !== []) {
            $shop->update($updates);
        }

        return response()->json([
            'ok' => true,
            'botId' => $botId,
            'botUsername' => $username,
            'firstName' => (string) ($response->json('result.first_name') ?? ''),
            'shop' => $shop->refresh()->toApiArray(true),
        ]);
    }

    public function verifyShopCustomerBot(Request $request, Shop $shop, CustomerMenuBotService $botService): JsonResponse
    {
        if (! $shop->isPro()) {
            return response()->json([
                'message' => 'Customer Menu & Telegram Bot requires the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }
        $result = $botService->verifyBot($shop);
        if (! $result['ok']) {
            return response()->json(['message' => $result['error'] ?? 'Could not verify customer bot.'], 422);
        }

        return response()->json([
            'ok' => true,
            'botUsername' => $result['username'] ?? '',
            'botId' => $result['botId'] ?? '',
            'firstName' => $result['firstName'] ?? '',
            'shop' => $shop->refresh()->toApiArray(true),
        ]);
    }

    public function setShopCustomerBotWebhook(Request $request, Shop $shop, CustomerMenuBotService $botService): JsonResponse
    {
        if (! $shop->isPro()) {
            return response()->json([
                'message' => 'Customer Menu & Telegram Bot requires the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }
        if (filled($request->input('customerBotMenuBaseUrl'))) {
            $this->saveShopCustomerMenuBaseUrl($shop, (string) $request->input('customerBotMenuBaseUrl'));
        }
        $baseUrl = trim((string) ($request->input('baseUrl') ?: config('app.url') ?: $request->getSchemeAndHttpHost()));
        $result = $botService->registerWebhook($shop, $baseUrl);
        if (! $result['ok']) {
            return response()->json(['message' => $result['error'] ?? 'Could not register webhook.'], 422);
        }

        return response()->json([
            'ok' => true,
            'webhookUrl' => $result['webhookUrl'],
            'shop' => $shop->refresh()->toApiArray(true),
        ]);
    }

    public function syncShopCustomerBot(Request $request, Shop $shop, CustomerMenuBotService $botService): JsonResponse
    {
        if (! $shop->isPro()) {
            return response()->json([
                'message' => 'Customer Menu & Telegram Bot requires the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }
        if (filled($request->input('customerBotMenuBaseUrl'))) {
            $this->saveShopCustomerMenuBaseUrl($shop, (string) $request->input('customerBotMenuBaseUrl'));
        }
        $menuBaseUrl = $this->resolveShopCustomerMenuBaseUrl($shop, $request);
        $result = $botService->syncSubscribers($shop, $menuBaseUrl);
        if (! $result['ok']) {
            return response()->json(['message' => $result['error'] ?? 'Could not sync subscribers.'], 422);
        }

        return response()->json([
            'ok' => true,
            'synced' => $result['synced'],
            'newSubscribers' => $result['newSubscribers'],
            'subscriberCount' => CustomerBotSubscriber::withoutShopScope()->where('shop_id', $shop->id)->count(),
        ]);
    }

    private function normalizeCustomerPublicOrigin(string $raw): string
    {
        $first = trim(explode(',', $raw)[0] ?? '');
        if ($first === '' || ! preg_match('#^https?://#i', $first)) {
            return '';
        }
        $parts = parse_url($first);
        if (! is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
            return '';
        }
        $host = strtolower((string) $parts['host']);
        if ($host === 'localhost' || $host === '127.0.0.1' || str_ends_with($host, '.run.app')) {
            return '';
        }
        $port = isset($parts['port']) ? ":{$parts['port']}" : '';

        return strtolower((string) $parts['scheme'])."://{$host}{$port}";
    }

    private function saveShopCustomerMenuBaseUrl(Shop $shop, string $raw): void
    {
        $clean = $this->normalizeCustomerPublicOrigin($raw);
        if ($clean === '') {
            return;
        }
        DB::table('settings')->updateOrInsert(
            ['key' => "customer_menu_base_url_{$shop->id}"],
            ['value' => $clean, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    private function resolveShopCustomerMenuBaseUrl(Shop $shop, Request $request): string
    {
        $stored = (string) (DB::table('settings')->where('key', "customer_menu_base_url_{$shop->id}")->value('value') ?? '');
        $normalizedStored = $this->normalizeCustomerPublicOrigin($stored);
        if ($normalizedStored !== '') {
            return $normalizedStored;
        }
        $envOrigin = $this->normalizeCustomerPublicOrigin((string) config('services.frontend.url', ''));
        if ($envOrigin !== '') {
            return $envOrigin;
        }

        return $request->getSchemeAndHttpHost();
    }

    public function getSettings(): JsonResponse
    {
        $hasDbToken = filled(DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value'));
        $branding = $this->brandingPayload();

        return response()->json([
            'platformName' => $branding['platformName'],
            'appShortName' => $branding['shortName'],
            'appLogoUrl' => $branding['appLogoUrl'],
            'appThemeColor' => $branding['themeColor'],
            'appBackgroundColor' => $branding['backgroundColor'],
            'appLogoUpdatedAt' => $branding['updatedAt'],
            'supportContact' => DB::table('settings')->where('key', 'supportContact')->value('value') ?? '',
            'defaultTrialDays' => (int) (DB::table('settings')->where('key', 'defaultTrialDays')->value('value') ?? 30),
            'telegramConfigured' => $hasDbToken || filled(config('services.telegram.bot_token')),
            'hasCustomTelegramToken' => $hasDbToken,
            'telegramBotUsername' => (string) (DB::table('settings')->where('key', 'platform_telegram_bot_username')->value('value') ?? ''),
            'telegramBotId' => (string) (DB::table('settings')->where('key', 'platform_telegram_bot_id')->value('value') ?? ''),
        ]);
    }

    public function saveSettings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'platformName' => ['nullable', 'string', 'max:120'],
            'appShortName' => ['nullable', 'string', 'max:20'],
            'appLogoUrl' => ['nullable', 'string', 'max:500'],
            'appThemeColor' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'appBackgroundColor' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'supportContact' => ['nullable', 'string', 'max:180'],
            'defaultTrialDays' => ['nullable', 'integer', 'min:1', 'max:365'],
            'telegramBotToken' => ['nullable', 'string', 'max:255'],
            'clearTelegramBotToken' => ['sometimes', 'boolean'],
            'telegramBotUsername' => ['nullable', 'string', 'max:64'],
            'telegramBotId' => ['nullable', 'string', 'max:64'],
        ]);

        if (array_key_exists('appLogoUrl', $data)) {
            $rawLogo = trim((string) ($data['appLogoUrl'] ?? ''));
            if ($rawLogo !== '' && ! $this->isSafeLogoUrl($rawLogo)) {
                return response()->json(['message' => 'App logo URL must start with http://, https://, or /storage/.'], 422);
            }
            $oldLogo = (string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? '');
            $this->upsertSetting('platformAppLogoUrl', $rawLogo);
            $this->upsertSetting('platformAppLogoUpdatedAt', (string) now()->timestamp);
            if ($oldLogo !== '' && $oldLogo !== $rawLogo) {
                $this->deleteStoredPlatformLogo($oldLogo);
            }
        }

        if (array_key_exists('platformName', $data)) {
            $this->upsertSetting('platformName', trim((string) ($data['platformName'] ?? '')));
            $this->upsertSetting('platformAppLogoUpdatedAt', (string) now()->timestamp);
        }
        foreach (['supportContact', 'defaultTrialDays'] as $key) {
            if (array_key_exists($key, $data)) {
                $this->upsertSetting($key, (string) ($data[$key] ?? ''));
            }
        }
        if (array_key_exists('appShortName', $data)) {
            $this->upsertSetting('platformAppShortName', trim((string) ($data['appShortName'] ?? '')));
            $this->upsertSetting('platformAppLogoUpdatedAt', (string) now()->timestamp);
        }
        if (array_key_exists('appThemeColor', $data) && filled($data['appThemeColor'])) {
            $this->upsertSetting('platformAppThemeColor', strtolower(trim((string) $data['appThemeColor'])));
            $this->upsertSetting('platformAppLogoUpdatedAt', (string) now()->timestamp);
        }
        if (array_key_exists('appBackgroundColor', $data) && filled($data['appBackgroundColor'])) {
            $this->upsertSetting('platformAppBackgroundColor', strtolower(trim((string) $data['appBackgroundColor'])));
            $this->upsertSetting('platformAppLogoUpdatedAt', (string) now()->timestamp);
            $currentLogo = (string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? '');
            if (str_starts_with($currentLogo, '/storage/platform/')) {
                $this->generatePlatformIconSet(ltrim(substr($currentLogo, strlen('/storage/')), '/'));
            }
        }

        if ((bool) ($data['clearTelegramBotToken'] ?? false)) {
            DB::table('settings')->where('key', 'platform_telegram_bot_token')->delete();
        } elseif (filled($data['telegramBotToken'] ?? null)) {
            $this->upsertSetting('platform_telegram_bot_token', Crypt::encryptString(trim((string) $data['telegramBotToken'])));
        }
        if (array_key_exists('telegramBotUsername', $data)) {
            $this->upsertSetting('platform_telegram_bot_username', ltrim(trim((string) ($data['telegramBotUsername'] ?? '')), '@'));
        }
        if (array_key_exists('telegramBotId', $data)) {
            $this->upsertSetting('platform_telegram_bot_id', trim((string) ($data['telegramBotId'] ?? '')));
        }

        ActivityLogger::record('super_admin_updated_settings', $request->user(), 'platform', null, [
            'keys' => array_keys($data),
        ], $request);

        return $this->getSettings();
    }

    public function uploadAppLogo(Request $request): JsonResponse
    {
        $request->validate([
            'logo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:4096'],
        ]);

        $oldUrl = (string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? '');
        $path = $request->file('logo')->store('platform', 'public');
        if (! $path) {
            return response()->json(['message' => 'Unable to save the home screen logo.'], 500);
        }

        $logoUrl = '/storage/'.ltrim($path, '/');
        $version = (string) now()->timestamp;
        $this->upsertSetting('platformAppLogoUrl', $logoUrl);
        $this->upsertSetting('platformAppLogoUpdatedAt', $version);
        $this->generatePlatformIconSet($path);

        if ($oldUrl !== '' && $oldUrl !== $logoUrl) {
            $this->deleteStoredPlatformLogo($oldUrl);
        }

        ActivityLogger::record('super_admin_uploaded_app_logo', $request->user(), 'platform', null, [], $request);

        return response()->json([
            'appLogoUrl' => $logoUrl,
            'appLogoUpdatedAt' => $version,
            'branding' => $this->brandingPayload(),
        ]);
    }

    public function deleteAppLogo(Request $request): JsonResponse
    {
        $oldUrl = (string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? '');
        $version = (string) now()->timestamp;
        $this->upsertSetting('platformAppLogoUrl', '');
        $this->upsertSetting('platformAppLogoUpdatedAt', $version);

        if ($oldUrl !== '') {
            $this->deleteStoredPlatformLogo($oldUrl);
        }
        $this->deleteGeneratedPlatformIcons();

        ActivityLogger::record('super_admin_deleted_app_logo', $request->user(), 'platform', null, [], $request);

        return response()->json([
            'appLogoUrl' => '',
            'appLogoUpdatedAt' => $version,
            'branding' => $this->brandingPayload(),
        ]);
    }

    public function saveLanguagePreference(Request $request): JsonResponse
    {
        $data = $request->validate([
            'language' => ['required', 'string', 'in:km,en'],
        ]);

        TelegramDailyReportService::rememberLanguage($data['language']);

        return response()->json(['language' => $data['language']]);
    }

    public function publicBranding(): JsonResponse
    {
        return response()
            ->json($this->brandingPayload())
            ->header('Cache-Control', 'no-cache, max-age=0, must-revalidate');
    }

    public function manifest()
    {
        $branding = $this->brandingPayload();
        $version = rawurlencode($branding['updatedAt'] ?: '1');
        $hasLogo = $branding['appLogoUrl'] !== '';
        $isLocalLogo = $hasLogo && str_starts_with($branding['appLogoUrl'], '/storage/');

        if ($isLocalLogo) {
            $icons = [
                [
                    'src' => "/api/app-icon/192.png?v={$version}",
                    'sizes' => '192x192',
                    'type' => 'image/png',
                    'purpose' => 'any',
                ],
                [
                    'src' => "/api/app-icon/512.png?v={$version}",
                    'sizes' => '512x512',
                    'type' => 'image/png',
                    'purpose' => 'any',
                ],
                [
                    'src' => "/api/app-icon/maskable-512.png?v={$version}",
                    'sizes' => '512x512',
                    'type' => 'image/png',
                    'purpose' => 'maskable',
                ],
            ];
        } elseif ($hasLogo) {
            $iconType = $this->guessImageMime($branding['appLogoUrl']);
            $icons = [
                [
                    'src' => $branding['appLogoUrl'],
                    'sizes' => '192x192',
                    'type' => $iconType,
                    'purpose' => 'any',
                ],
                [
                    'src' => $branding['appLogoUrl'],
                    'sizes' => '512x512',
                    'type' => $iconType,
                    'purpose' => 'any',
                ],
            ];
        } else {
            $icons = [
                [
                    'src' => '/pwa-192x192.png',
                    'sizes' => '192x192',
                    'type' => 'image/png',
                    'purpose' => 'any',
                ],
                [
                    'src' => '/pwa-512x512.png',
                    'sizes' => '512x512',
                    'type' => 'image/png',
                    'purpose' => 'any',
                ],
                [
                    'src' => '/pwa-maskable-512x512.png',
                    'sizes' => '512x512',
                    'type' => 'image/png',
                    'purpose' => 'maskable',
                ],
            ];
        }

        $manifest = [
            'id' => '/',
            'name' => $branding['platformName'],
            'short_name' => $branding['shortName'],
            'description' => 'Multi-tenant cafe & restaurant POS system for orders, menus, stock alerts, and reports.',
            'start_url' => '/',
            'scope' => '/',
            'display' => 'standalone',
            'orientation' => 'any',
            'theme_color' => $branding['themeColor'],
            'background_color' => $branding['backgroundColor'],
            'icons' => $icons,
        ];

        return response()
            ->json($manifest, 200, ['Content-Type' => 'application/manifest+json; charset=utf-8'])
            ->header('Cache-Control', 'no-cache, max-age=0, must-revalidate');
    }

    public function appIcon(string $variant)
    {
        $allowed = [
            'favicon.png' => 'platform/icons/favicon-32x32.png',
            '180.png' => 'platform/icons/apple-touch-icon.png',
            '192.png' => 'platform/icons/pwa-192x192.png',
            '512.png' => 'platform/icons/pwa-512x512.png',
            'maskable-512.png' => 'platform/icons/pwa-maskable-512x512.png',
        ];
        if (! isset($allowed[$variant])) {
            abort(404);
        }

        $disk = Storage::disk('public');
        $generatedPath = $allowed[$variant];
        if ($disk->exists($generatedPath)) {
            return response($disk->get($generatedPath), 200, [
                'Content-Type' => 'image/png',
                'Cache-Control' => 'public, max-age=300',
            ]);
        }

        $logoUrl = (string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? '');
        if ($logoUrl !== '' && str_starts_with($logoUrl, '/storage/platform/')) {
            $rel = ltrim(substr($logoUrl, strlen('/storage/')), '/');
            if ($disk->exists($rel)) {
                $mime = $disk->mimeType($rel) ?: 'image/png';

                return response($disk->get($rel), 200, [
                    'Content-Type' => $mime,
                    'Cache-Control' => 'public, max-age=300',
                ]);
            }
        } elseif ($logoUrl !== '' && $this->isSafeLogoUrl($logoUrl)) {
            return redirect()->away($logoUrl, 302);
        }

        $staticFallbacks = [
            'favicon.png' => '/favicon-32x32.png',
            '180.png' => '/apple-touch-icon.png',
            '192.png' => '/pwa-192x192.png',
            '512.png' => '/pwa-512x512.png',
            'maskable-512.png' => '/pwa-maskable-512x512.png',
        ];

        return redirect($staticFallbacks[$variant], 302);
    }

    private function brandingPayload(): array
    {
        $platformName = trim((string) (DB::table('settings')->where('key', 'platformName')->value('value') ?? ''));
        if ($platformName === '') {
            $platformName = 'Goodday SaaS POS';
        }
        $shortName = trim((string) (DB::table('settings')->where('key', 'platformAppShortName')->value('value') ?? ''));
        if ($shortName === '') {
            $shortName = mb_substr($platformName, 0, 12);
        }
        $rawLogo = trim((string) (DB::table('settings')->where('key', 'platformAppLogoUrl')->value('value') ?? ''));
        $appLogoUrl = ($rawLogo !== '' && $this->isSafeLogoUrl($rawLogo)) ? $rawLogo : '';
        $themeColor = trim((string) (DB::table('settings')->where('key', 'platformAppThemeColor')->value('value') ?? ''));
        if (! preg_match('/^#[0-9a-fA-F]{6}$/', $themeColor)) {
            $themeColor = '#009944';
        }
        $bgColor = trim((string) (DB::table('settings')->where('key', 'platformAppBackgroundColor')->value('value') ?? ''));
        if (! preg_match('/^#[0-9a-fA-F]{6}$/', $bgColor)) {
            $bgColor = '#08120c';
        }
        $updatedAt = (string) (DB::table('settings')->where('key', 'platformAppLogoUpdatedAt')->value('value') ?? '');

        return [
            'platformName' => $platformName,
            'shortName' => $shortName,
            'appLogoUrl' => $appLogoUrl,
            'themeColor' => strtolower($themeColor),
            'backgroundColor' => strtolower($bgColor),
            'updatedAt' => $updatedAt,
            'iconsReady' => $appLogoUrl !== '' && str_starts_with($appLogoUrl, '/storage/platform/'),
        ];
    }

    private function upsertSetting(string $key, string $value): void
    {
        DB::table('settings')->updateOrInsert(
            ['key' => $key],
            ['value' => $value, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    private function isSafeLogoUrl(string $url): bool
    {
        if (str_starts_with($url, '/storage/') && ! str_contains($url, '..')) {
            return true;
        }

        return (bool) (preg_match('#^https?://#i', $url) && filter_var($url, FILTER_VALIDATE_URL));
    }

    private function guessImageMime(string $url): string
    {
        $path = strtolower((string) parse_url($url, PHP_URL_PATH));
        if (str_ends_with($path, '.jpg') || str_ends_with($path, '.jpeg')) {
            return 'image/jpeg';
        }
        if (str_ends_with($path, '.webp')) {
            return 'image/webp';
        }

        return 'image/png';
    }

    private function deleteStoredPlatformLogo(string $logoUrl): void
    {
        if (! str_starts_with($logoUrl, '/storage/platform/')) {
            return;
        }
        $rel = ltrim(substr($logoUrl, strlen('/storage/')), '/');
        if ($rel !== '' && ! str_contains($rel, '..')) {
            Storage::disk('public')->delete($rel);
        }
    }

    private function deleteGeneratedPlatformIcons(): void
    {
        $disk = Storage::disk('public');
        foreach (['favicon-32x32.png', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'] as $file) {
            $disk->delete("platform/icons/{$file}");
        }
    }

    private function generatePlatformIconSet(string $relativePath): void
    {
        if (! function_exists('imagecreatetruecolor') || ! function_exists('imagecreatefromstring')) {
            return;
        }

        $disk = Storage::disk('public');
        if (! $disk->exists($relativePath)) {
            return;
        }
        $bytes = $disk->get($relativePath);
        $source = @imagecreatefromstring($bytes);
        if (! $source) {
            return;
        }

        $srcW = imagesx($source);
        $srcH = imagesy($source);
        if ($srcW <= 0 || $srcH <= 0) {
            imagedestroy($source);

            return;
        }

        $bgHex = trim((string) (DB::table('settings')->where('key', 'platformAppBackgroundColor')->value('value') ?? '#08120c'));
        if (! preg_match('/^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/', $bgHex, $m)) {
            $m = [null, '08', '12', '0c'];
        }
        $bgR = hexdec($m[1]);
        $bgG = hexdec($m[2]);
        $bgB = hexdec($m[3]);

        $specs = [
            'platform/icons/favicon-32x32.png' => [32, 0.0, false],
            'platform/icons/apple-touch-icon.png' => [180, 0.06, true],
            'platform/icons/pwa-192x192.png' => [192, 0.0, false],
            'platform/icons/pwa-512x512.png' => [512, 0.0, false],
            'platform/icons/pwa-maskable-512x512.png' => [512, 0.14, true],
        ];

        foreach ($specs as $outPath => [$size, $padRatio, $opaqueBg]) {
            $canvas = imagecreatetruecolor($size, $size);
            imagealphablending($canvas, true);
            imagesavealpha($canvas, ! $opaqueBg);

            if ($opaqueBg) {
                $bg = imagecolorallocate($canvas, $bgR, $bgG, $bgB);
                imagefilledrectangle($canvas, 0, 0, $size, $size, $bg);
            } else {
                $transparent = imagecolorallocatealpha($canvas, 0, 0, 0, 127);
                imagefill($canvas, 0, 0, $transparent);
            }

            $inner = (int) round($size * (1 - $padRatio * 2));
            $scale = min($inner / $srcW, $inner / $srcH);
            $drawW = max(1, (int) round($srcW * $scale));
            $drawH = max(1, (int) round($srcH * $scale));
            $dstX = (int) round(($size - $drawW) / 2);
            $dstY = (int) round(($size - $drawH) / 2);

            imagecopyresampled($canvas, $source, $dstX, $dstY, 0, 0, $drawW, $drawH, $srcW, $srcH);

            ob_start();
            imagepng($canvas, null, 6);
            $png = ob_get_clean();
            imagedestroy($canvas);

            if (is_string($png) && $png !== '') {
                $disk->put($outPath, $png);
            }
        }

        imagedestroy($source);
    }
}
