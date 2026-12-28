<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyTelegramBinding;
use App\Services\LoyaltyTokenService;
use App\Services\TelegramMessenger;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class LoyaltyRuleController extends Controller
{
    use ResolvesLoyaltyShop;

    public function index(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $rules = LoyaltyRule::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with('rewardProduct')
            ->orderByDesc('active')
            ->orderBy('required_spend')
            ->orderBy('required_visits')
            ->orderBy('id')
            ->get();

        return response()->json(['rules' => $rules->map(fn (LoyaltyRule $rule) => $presenter->rule($rule))->values()]);
    }

    public function store(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $rule = LoyaltyRule::withoutShopScope()->create([
            ...$this->validatedRule($request, $shopId),
            'shop_id' => $shopId,
        ]);

        return response()->json($presenter->rule($rule->load('rewardProduct')), 201);
    }

    public function update(Request $request, int $ruleId, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $rule = LoyaltyRule::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($ruleId)
            ->firstOrFail();
        $rule->update($this->validatedRule($request, $shopId));

        return response()->json($presenter->rule($rule->refresh()->load('rewardProduct')));
    }

    public function destroy(Request $request, int $ruleId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $rule = LoyaltyRule::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($ruleId)
            ->firstOrFail();
        $rule->delete();

        return response()->json(['message' => 'Save points rule removed.']);
    }

    public function settings(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        $this->managerOnly($request);
        $shop = app(\App\Support\ShopContext::class)->resolveEffectiveShop();

        return response()->json([
            'botConfigured' => $telegram->isConfigured($shop),
            'managedBySuperAdmin' => true,
            'usingDedicatedBot' => (bool) ($shop?->hasTelegramBotToken() ?? false),
            'botUsername' => (string) ($shop?->telegram_bot_username ?: (DB::table('settings')->where('key', 'platform_telegram_bot_username')->value('value') ?? DB::table('settings')->where('key', 'telegramBotUsername')->value('value') ?? '')),
        ]);
    }

    public function saveSettings(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        abort_unless($request->user()?->role === 'super_admin', 403, 'Telegram bot settings are managed by Super Admin.');
        $data = $request->validate(['botToken' => ['nullable', 'string', 'max:200']]);
        if (filled($data['botToken'] ?? null)) {
            DB::table('settings')->updateOrInsert(
                ['key' => 'loyalty_bot_token'],
                ['value' => Crypt::encryptString(trim($data['botToken'])), 'updated_at' => now(), 'created_at' => now()],
            );
        }

        return response()->json([
            'botConfigured' => $telegram->isConfigured(),
            'managedBySuperAdmin' => true,
            'usingDedicatedBot' => filled(DB::table('settings')->where('key', 'loyalty_bot_token')->value('value')),
            'botUsername' => (string) (DB::table('settings')->where('key', 'platform_telegram_bot_username')->value('value') ?? DB::table('settings')->where('key', 'telegramBotUsername')->value('value') ?? ''),
        ]);
    }

    public function testTelegram(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        $this->managerOnly($request);
        $shop = $this->resolveLoyaltyShop($request);
        $token = $telegram->botToken($shop);
        if (! $token) {
            return response()->json(['message' => 'No Telegram bot token is configured.'], 422);
        }

        try {
            $me = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getMe");
            if (! $me->successful() || ! $me->json('ok')) {
                $description = $me->json('description');

                return response()->json([
                    'message' => is_string($description) ? mb_substr($description, 0, 240) : 'Telegram rejected the bot token.',
                ], 422);
            }
            $webhook = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getWebhookInfo");
            $webhookUrl = $webhook->successful() && $webhook->json('ok') ? (string) ($webhook->json('result.url') ?? '') : '';
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram.'], 502);
        }

        $username = (string) ($me->json('result.username') ?? '');
        if ($username !== '') {
            DB::table('settings')->updateOrInsert(
                ['key' => 'telegramBotUsername'],
                ['value' => $username, 'updated_at' => now(), 'created_at' => now()],
            );
        }

        return response()->json([
            'ok' => true,
            'botUsername' => $username,
            'firstName' => (string) ($me->json('result.first_name') ?? ''),
            'webhookActive' => $webhookUrl !== '',
            'webhookUrl' => $webhookUrl,
        ]);
    }

    /**
     * Match recent Telegram /start bind_<token> (strictly shop-scoped & signed) updates.
     */
    public function syncTelegram(Request $request, TelegramMessenger $telegram, LoyaltyTokenService $tokens): JsonResponse
    {
        $this->managerOnly($request);
        $shop = $this->resolveLoyaltyShop($request);
        $shopId = (int) $shop->id;
        $token = $telegram->botToken($shop);
        if (! $token) {
            return response()->json(['message' => 'No Telegram bot token is configured.'], 422);
        }

        try {
            $response = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getUpdates", [
                'limit' => 100,
                'allowed_updates' => ['message'],
            ]);
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram.'], 502);
        }

        if (! $response->successful() || ! $response->json('ok')) {
            $description = $response->json('description');
            if (is_string($description) && stripos($description, 'webhook is active') !== false) {
                return response()->json([
                    'message' => 'This bot has an active webhook on another service, so automatic sync is blocked. Use a dedicated Save Points bot token from @BotFather without a webhook.',
                ], 422);
            }

            return response()->json([
                'message' => is_string($description) ? mb_substr($description, 0, 240) : 'Telegram rejected the sync request.',
            ], 422);
        }

        $updates = $response->json('result', []);
        $linked = 0;

        foreach ($updates as $update) {
            $message = $update['message'] ?? null;
            $chatId = $message['chat']['id'] ?? null;
            $text = trim((string) ($message['text'] ?? ''));
            if (! is_array($message) || $chatId === null) {
                continue;
            }

            if (preg_match('/^\/start(?:@\w+)?\s+(bind_[A-Za-z0-9_]+)$/i', $text, $matches)) {
                try {
                    $tokens->completeBinding(
                        $matches[1],
                        (string) $chatId,
                        isset($message['chat']['username']) ? (string) $message['chat']['username'] : null,
                        LoyaltyTelegramBinding::VIA_BOT_START,
                        $shopId,
                    );
                    $linked++;
                } catch (\Throwable) {
                    // Reject tampered, expired, used, or cross-shop bind tokens silently during polling.
                }
            }
        }

        return response()->json([
            'linked' => $linked,
            'checkedUpdates' => count($updates),
        ]);
    }

    /** @return array{name: string, required_visits: int, required_spend: float, reward_type: string, reward_percent: ?float, reward_product_id: ?string, active: bool} */
    private function validatedRule(Request $request, int $shopId): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'requiredVisits' => ['required', 'integer', 'min:0', 'max:1000'],
            'requiredSpend' => ['required', 'numeric', 'min:0', 'max:10000000'],
            'rewardType' => ['required', Rule::in([LoyaltyRule::REWARD_PERCENT, LoyaltyRule::REWARD_FREE_PRODUCT])],
            'rewardPercent' => ['nullable', 'required_if:rewardType,'.LoyaltyRule::REWARD_PERCENT, 'numeric', 'gt:0', 'lte:100'],
            'rewardProductId' => ['nullable', 'required_if:rewardType,'.LoyaltyRule::REWARD_FREE_PRODUCT, 'string', Rule::exists('products', 'id')->where(fn ($q) => $q->where('shop_id', $shopId))],
            'active' => ['required', 'boolean'],
        ]);
        if ((int) $data['requiredVisits'] === 0 && (float) $data['requiredSpend'] <= 0) {
            throw ValidationException::withMessages([
                'requiredVisits' => ['Set how many visits or how much spending is needed to earn this reward.'],
            ]);
        }

        return [
            'name' => trim($data['name']),
            'required_visits' => (int) $data['requiredVisits'],
            'required_spend' => round((float) $data['requiredSpend'], 2),
            'reward_type' => $data['rewardType'],
            'reward_percent' => $data['rewardType'] === LoyaltyRule::REWARD_PERCENT ? round((float) $data['rewardPercent'], 2) : null,
            'reward_product_id' => $data['rewardType'] === LoyaltyRule::REWARD_FREE_PRODUCT ? $data['rewardProductId'] : null,
            'active' => (bool) $data['active'],
        ];
    }

    private function managerOnly(Request $request): void
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Only a manager can manage save points settings.');
    }
}
