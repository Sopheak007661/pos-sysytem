<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\CustomerBotSubscriber;
use App\Models\Shop;
use App\Services\ActivityLogger;
use App\Services\CustomerMenuBotService;
use App\Services\TelegramDailyReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;

class CustomerMenuBotController extends Controller
{
    use ResolvesLoyaltyShop;

    /**
     * Public landing-page data for /menu-hub/{slug} (two options: online menu & Telegram bot).
     */
    public function publicHub(string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', strtolower(trim($slug)))->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'This shop menu is temporarily unavailable because its subscription expired.'
                    : 'This shop menu is currently suspended.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
                'shop' => $shop->toPublicArray(),
            ], 403);
        }

        $username = ltrim(trim((string) ($shop->customer_bot_username ?? '')), '@');
        $botReady = $shop->isPro() && (bool) $shop->customer_bot_enabled && $username !== '';

        return response()->json([
            'shop' => [
                'id' => $shop->id,
                'slug' => $shop->slug,
                'name' => $shop->name,
                'logoUrl' => $shop->logo_url,
            ],
            'onlineMenuPath' => '/m/'.rawurlencode($shop->slug),
            'customerBotReady' => $botReady,
            'customerBotUsername' => $botReady ? $username : null,
            'customerBotUrl' => $botReady ? "https://t.me/{$username}?start=menu_".rawurlencode($shop->slug) : null,
        ]);
    }

    /**
     * Public Telegram webhook for a shop's own customer menu bot.
     */
    public function webhook(Request $request, string $slug, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = Shop::query()->where('slug', strtolower(trim($slug)))->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        $expectedSecret = $shop->decryptedCustomerBotWebhookSecret();
        if ($expectedSecret !== null) {
            $provided = (string) $request->header('X-Telegram-Bot-Api-Secret-Token', '');
            if (! hash_equals($expectedSecret, $provided)) {
                return response()->json(['message' => 'Invalid webhook secret.'], 403);
            }
        }

        if (! $shop->isPro() || ! $shop->customer_bot_enabled || ! $shop->hasCustomerBotToken()) {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $message = $request->input('message');
        if (! is_array($message)) {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $menuBaseUrl = $this->resolveShopMenuBaseUrl($shop, $request);
        $result = $botService->handleIncomingMessage($shop, $message, $menuBaseUrl, true);

        return response()->json([
            'ok' => true,
            'action' => $result['action'],
            'isNew' => $result['isNew'],
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);

        return response()->json($this->settingsPayload($shop, $request->user()?->isSuperAdmin() ?? false));
    }

    public function save(Request $request): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if ($denied = $this->requireSuperAdminAndPro($request, $shop)) {
            return $denied;
        }
        $data = $request->validate([
            'customerBotToken' => ['nullable', 'string', 'max:255'],
            'clearCustomerBotToken' => ['sometimes', 'boolean'],
            'customerBotUsername' => ['nullable', 'string', 'max:64'],
            'customerBotEnabled' => ['sometimes', 'boolean'],
            'customerBotAdminChatId' => ['nullable', 'string', 'max:80'],
            'menuBaseUrl' => ['nullable', 'string', 'max:255'],
        ]);

        if (array_key_exists('menuBaseUrl', $data)) {
            $this->saveShopMenuBaseUrl($shop, (string) ($data['menuBaseUrl'] ?? ''));
        }

        $updates = [];
        if (array_key_exists('customerBotUsername', $data)) {
            $clean = ltrim(trim((string) ($data['customerBotUsername'] ?? '')), '@');
            $clean = preg_replace('/^https?:\/\/t\.me\//i', '', $clean) ?? $clean;
            $clean = preg_replace('/[\/?#].*$/', '', $clean) ?? $clean;
            $updates['customer_bot_username'] = $clean !== '' ? $clean : null;
        }
        if (array_key_exists('customerBotAdminChatId', $data)) {
            $chatId = trim((string) ($data['customerBotAdminChatId'] ?? ''));
            $updates['customer_bot_admin_chat_id'] = $chatId !== '' ? $chatId : null;
        }
        if (array_key_exists('customerBotEnabled', $data)) {
            $updates['customer_bot_enabled'] = (bool) $data['customerBotEnabled'];
        }
        if ((bool) ($data['clearCustomerBotToken'] ?? false)) {
            $updates['customer_bot_token'] = null;
            $updates['customer_bot_webhook_secret'] = null;
        } elseif (filled($data['customerBotToken'] ?? null)) {
            $updates['customer_bot_token'] = Crypt::encryptString(trim((string) $data['customerBotToken']));
        }

        if ($updates !== []) {
            $shop->forceFill($updates)->save();
            ActivityLogger::record('admin_updated_customer_bot', $request->user(), 'shop', $shop->id, [
                'changed' => array_keys($updates),
            ], $request, (int) $shop->id);
        }

        return response()->json($this->settingsPayload($shop->refresh(), true));
    }

    public function verify(Request $request, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if ($denied = $this->requireSuperAdminAndPro($request, $shop)) {
            return $denied;
        }
        $result = $botService->verifyBot($shop);

        if (! $result['ok']) {
            return response()->json(['message' => $result['error'] ?? 'Could not verify bot.'], 422);
        }

        return response()->json([
            'ok' => true,
            'botUsername' => $result['username'] ?? '',
            'botId' => $result['botId'] ?? '',
            'firstName' => $result['firstName'] ?? '',
            'settings' => $this->settingsPayload($shop->refresh(), true),
        ]);
    }

    public function setWebhook(Request $request, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if ($denied = $this->requireSuperAdminAndPro($request, $shop)) {
            return $denied;
        }
        if (filled($request->input('menuBaseUrl'))) {
            $this->saveShopMenuBaseUrl($shop, (string) $request->input('menuBaseUrl'));
        }
        $baseUrl = trim((string) ($request->input('baseUrl') ?: config('app.url') ?: $request->getSchemeAndHttpHost()));
        $result = $botService->registerWebhook($shop, $baseUrl);

        if (! $result['ok']) {
            return response()->json(['message' => $result['error'] ?? 'Could not register webhook.'], 422);
        }

        return response()->json([
            'ok' => true,
            'webhookUrl' => $result['webhookUrl'],
            'settings' => $this->settingsPayload($shop->refresh(), true),
        ]);
    }

    public function sync(Request $request, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if ($denied = $this->requireSuperAdminAndPro($request, $shop)) {
            return $denied;
        }
        if (filled($request->input('menuBaseUrl'))) {
            $this->saveShopMenuBaseUrl($shop, (string) $request->input('menuBaseUrl'));
        }
        $menuBaseUrl = $this->resolveShopMenuBaseUrl($shop, $request);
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

    public function deleteToken(Request $request): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if ($denied = $this->requireSuperAdminAndPro($request, $shop)) {
            return $denied;
        }
        $shop->forceFill([
            'customer_bot_token' => null,
            'customer_bot_webhook_secret' => null,
            'customer_bot_enabled' => false,
        ])->save();

        return response()->json($this->settingsPayload($shop->refresh(), true));
    }

    public function subscribers(Request $request): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        if (! $shop->isPro()) {
            return response()->json([
                'total' => 0,
                'subscribers' => [],
            ]);
        }
        $search = trim((string) $request->query('search', ''));

        $items = CustomerBotSubscriber::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->when($search !== '', function ($query) use ($search): void {
                $norm = CustomerBotSubscriber::normalizePhone($search);
                $query->where(function ($sub) use ($search, $norm): void {
                    $sub->where('first_name', 'like', "%{$search}%")
                        ->orWhere('last_name', 'like', "%{$search}%")
                        ->orWhere('telegram_username', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%");
                    if ($norm !== '') {
                        $sub->orWhere('phone_normalized', 'like', "%{$norm}%");
                    }
                });
            })
            ->orderByDesc('joined_at')
            ->orderByDesc('id')
            ->limit(50)
            ->get()
            ->map(fn (CustomerBotSubscriber $sub) => $sub->toApiArray())
            ->values();

        return response()->json([
            'total' => CustomerBotSubscriber::withoutShopScope()->where('shop_id', $shop->id)->count(),
            'subscribers' => $items,
        ]);
    }

    /**
     * Cashier/Admin POS lookup: check whether a phone number has joined this shop's customer bot.
     */
    public function lookupByPhone(Request $request, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        $phone = trim((string) $request->query('phone', ''));
        if (strlen(CustomerBotSubscriber::normalizePhone($phone)) < 7) {
            return response()->json(['found' => false, 'botReady' => $shop->isCustomerBotReady()]);
        }

        $subscriber = $botService->findSubscriberByPhone($shop, $phone);

        return response()->json([
            'found' => $subscriber !== null,
            'botReady' => $shop->isCustomerBotReady(),
            'subscriber' => $subscriber?->toApiArray(),
        ]);
    }

    /**
     * Cashier/Admin: send an invoice for a shop order to the customer's joined Telegram bot account by phone.
     */
    public function sendInvoice(Request $request, string $orderId, CustomerMenuBotService $botService): JsonResponse
    {
        $shop = $this->resolveLoyaltyShop($request);
        $data = $request->validate([
            'phone' => ['required', 'string', 'min:7', 'max:40'],
            'language' => ['sometimes', 'nullable', 'in:km,en'],
        ]);

        $order = CafeOrder::withoutShopScope()
            ->with('items')
            ->where('shop_id', $shop->id)
            ->whereKey($orderId)
            ->firstOrFail();

        $lang = TelegramDailyReportService::resolveLanguage($request, $data['language'] ?? null);
        $result = $botService->sendInvoiceByPhone($shop, $order, $data['phone'], $lang);

        if (! $result['sent']) {
            return response()->json([
                'sent' => false,
                'matched' => $result['matched'],
                'message' => $result['error'] ?? 'Could not send invoice.',
            ], $result['matched'] ? 502 : 404);
        }

        return response()->json([
            'sent' => true,
            'matched' => true,
            'subscriberName' => $result['subscriberName'] ?? null,
            'message' => 'Invoice sent to customer Telegram bot.',
        ]);
    }

    private function menuBaseUrlSettingKey(Shop $shop): string
    {
        return "customer_menu_base_url_{$shop->id}";
    }

    private function normalizePublicOrigin(string $raw): string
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

    private function saveShopMenuBaseUrl(Shop $shop, string $raw): void
    {
        $clean = $this->normalizePublicOrigin($raw);
        $key = $this->menuBaseUrlSettingKey($shop);
        if ($clean === '') {
            return;
        }
        DB::table('settings')->updateOrInsert(
            ['key' => $key],
            ['value' => $clean, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    private function resolveShopMenuBaseUrl(Shop $shop, ?Request $request = null): string
    {
        $stored = (string) (DB::table('settings')->where('key', $this->menuBaseUrlSettingKey($shop))->value('value') ?? '');
        $normalizedStored = $this->normalizePublicOrigin($stored);
        if ($normalizedStored !== '') {
            return $normalizedStored;
        }

        $envOrigin = $this->normalizePublicOrigin((string) config('services.frontend.url', ''));
        if ($envOrigin !== '') {
            return $envOrigin;
        }

        return $request ? $request->getSchemeAndHttpHost() : '';
    }

    private function requireSuperAdminAndPro(Request $request, Shop $shop): ?JsonResponse
    {
        if (! $request->user()?->isSuperAdmin()) {
            return response()->json([
                'message' => 'Customer Menu Bot settings are managed by Super Admin. Please contact Super Admin to update them.',
                'code' => 'CUSTOMER_BOT_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }

        if (! $shop->isPro()) {
            return response()->json([
                'message' => 'Customer Menu & Telegram Bot requires the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }

        return null;
    }

    private function settingsPayload(Shop $shop, bool $isSuperAdmin = false): array
    {
        $username = ltrim(trim((string) ($shop->customer_bot_username ?? '')), '@');
        $menuBaseUrl = $this->resolveShopMenuBaseUrl($shop);
        $isPro = $shop->isPro();

        return [
            'shopId' => $shop->id,
            'shopSlug' => $shop->slug,
            'shopName' => $shop->name,
            'plan' => $shop->plan,
            'hasToken' => $shop->hasCustomerBotToken(),
            'customerBotUsername' => $username,
            'customerBotEnabled' => $isPro && (bool) $shop->customer_bot_enabled,
            'customerBotReady' => $shop->isCustomerBotReady(),
            'customerBotAdminChatId' => $isSuperAdmin ? (string) ($shop->customer_bot_admin_chat_id ?? '') : '',
            'menuBaseUrl' => $menuBaseUrl,
            'hasWebhookSecret' => filled($shop->customer_bot_webhook_secret),
            'menuHubPath' => '/menu-hub/'.rawurlencode($shop->slug),
            'digitalMenuPath' => '/m/'.rawurlencode($shop->slug),
            'botDeepLink' => $isPro && $username !== '' ? "https://t.me/{$username}?start=menu_".rawurlencode($shop->slug) : '',
            'subscriberCount' => $isPro ? CustomerBotSubscriber::withoutShopScope()->where('shop_id', $shop->id)->count() : 0,
        ];
    }
}
