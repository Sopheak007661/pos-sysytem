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
        $shop = $this->resolveLoyaltyShop($request);
        $isPro = $shop->isPro();

        return response()->json([
            'botConfigured' => $telegram->isCustomerBotConfigured($shop),
            'managedBySuperAdmin' => true,
            'isCustomerBot' => true,
            'planAllowed' => $isPro,
            'usingDedicatedBot' => $isPro && $shop->hasCustomerBotToken(),
            'botUsername' => $isPro ? ltrim(trim((string) ($shop->customer_bot_username ?? '')), '@') : '',
        ]);
    }

    public function saveSettings(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        abort_unless($request->user()?->role === 'super_admin', 403, 'Telegram bot settings are managed by Super Admin.');
        $shop = $this->resolveLoyaltyShop($request);
        $isPro = $shop->isPro();

        return response()->json([
            'botConfigured' => $telegram->isCustomerBotConfigured($shop),
            'managedBySuperAdmin' => true,
            'isCustomerBot' => true,
            'planAllowed' => $isPro,
            'usingDedicatedBot' => $isPro && $shop->hasCustomerBotToken(),
            'botUsername' => $isPro ? ltrim(trim((string) ($shop->customer_bot_username ?? '')), '@') : '',
        ]);
    }

    public function testTelegram(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        $this->managerOnly($request);
        $shop = $this->resolveLoyaltyShop($request);
        $token = $telegram->customerBotToken($shop);
        if (! $token) {
            return response()->json([
                'message' => 'Customer bot is not configured or enabled for this shop (Pro plan required).',
            ], 422);
        }

        try {
            $me = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getMe");
            if (! $me->successful() || ! $me->json('ok')) {
                $description = $me->json('description');

                return response()->json([
                    'message' => is_string($description) ? mb_substr($description, 0, 240) : 'Telegram rejected the customer bot token.',
                ], 422);
            }
            $webhook = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getWebhookInfo");
            $webhookUrl = $webhook->successful() && $webhook->json('ok') ? (string) ($webhook->json('result.url') ?? '') : '';
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram.'], 502);
        }

        $username = ltrim(trim((string) ($me->json('result.username') ?? '')), '@');
        if ($username !== '') {
            $shop->forceFill(['customer_bot_username' => $username])->save();
        }

        return response()->json([
            'ok' => true,
            'isCustomerBot' => true,
            'botUsername' => $username,
            'firstName' => (string) ($me->json('result.first_name') ?? ''),
            'webhookActive' => $webhookUrl !== '',
            'webhookUrl' => $webhookUrl,
        ]);
    }

    /**
     * Sync recent Customer Bot updates (bind tokens & shared phone numbers) for this shop.
     * Also links existing phone-matched CustomerBotSubscribers to loyalty cards.
     */
    public function syncTelegram(
        Request $request,
        TelegramMessenger $telegram,
        LoyaltyTokenService $tokens,
        \App\Services\CustomerMenuBotService $customerBot,
    ): JsonResponse {
        $this->managerOnly($request);
        $shop = $this->resolveLoyaltyShop($request);
        $shopId = (int) $shop->id;
        $token = $telegram->customerBotToken($shop);
        if (! $token) {
            return response()->json([
                'message' => 'Customer bot is not configured or enabled for this shop (Pro plan required).',
            ], 422);
        }

        $linked = 0;
        $checkedUpdates = 0;
        $webhookActive = false;

        try {
            $response = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getUpdates", [
                'limit' => 100,
                'allowed_updates' => ['message'],
            ]);
            if ($response->successful() && $response->json('ok')) {
                $updates = (array) $response->json('result', []);
                $checkedUpdates = count($updates);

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
                        continue;
                    }

                    $res = $customerBot->handleIncomingMessage($shop, $message, '', false);
                    if (! empty($res['loyaltyLinked'])) {
                        $linked++;
                    }
                }
            } else {
                $description = (string) ($response->json('description') ?? '');
                if (stripos($description, 'webhook is active') !== false) {
                    $webhookActive = true;
                } else {
                    return response()->json([
                        'message' => $description !== '' ? mb_substr($description, 0, 240) : 'Telegram rejected the sync request.',
                    ], 422);
                }
            }
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram.'], 502);
        }

        // Also match any already-joined CustomerBotSubscribers by phone number to loyalty cards.
        $linked += $customerBot->linkSubscribersToLoyaltyCards($shop);

        return response()->json([
            'linked' => $linked,
            'checkedUpdates' => $checkedUpdates,
            'webhookActive' => $webhookActive,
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
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can manage save points settings.');
    }
}
