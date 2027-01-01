<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyTelegramBinding;
use App\Models\Shop;
use App\Services\LoyaltyDispatchService;
use App\Services\LoyaltyTokenService;
use App\Services\TelegramMessenger;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class LoyaltyTelegramController extends Controller
{
    use ResolvesLoyaltyShop;

    public function createBindLink(
        Request $request,
        int $cardId,
        LoyaltyTokenService $tokens,
    ): JsonResponse {
        $shop = $this->resolveLoyaltyShop($request);
        $card = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereKey($cardId)
            ->firstOrFail();

        $issued = $tokens->createBindToken($shop, $card, $request->user(), 30);
        $botUsername = $this->resolveBotUsername($shop);
        $deepLink = $botUsername !== ''
            ? "https://t.me/{$botUsername}?start=".urlencode($issued['startParam'])
            : null;

        return response()->json([
            'startParam' => $issued['startParam'],
            'deepLink' => $deepLink,
            'botUsername' => $botUsername !== '' ? $botUsername : null,
            'expiresAt' => $issued['expiresAt'],
        ], 201);
    }

    public function createReceiptLink(
        Request $request,
        int $cardId,
        LoyaltyTokenService $tokens,
    ): JsonResponse {
        $shop = $this->resolveLoyaltyShop($request);
        $card = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereKey($cardId)
            ->firstOrFail();

        $data = $request->validate([
            'orderId' => ['required', 'string', 'max:80'],
        ]);

        $order = CafeOrder::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereKey($data['orderId'])
            ->firstOrFail();

        $issued = $tokens->createReceiptToken($shop, $card, $order, $request->user(), 1440);
        $botUsername = $this->resolveBotUsername($shop);
        $deepLink = $botUsername !== ''
            ? "https://t.me/{$botUsername}?start=".urlencode($issued['startParam'])
            : null;

        return response()->json([
            'startParam' => $issued['startParam'],
            'deepLink' => $deepLink,
            'botUsername' => $botUsername !== '' ? $botUsername : null,
            'expiresAt' => $issued['expiresAt'],
        ], 201);
    }

    public function resolveToken(
        Request $request,
        string $startParam,
        LoyaltyTokenService $tokens,
        LoyaltyPresenter $presenter,
    ): JsonResponse {
        $shopId = $this->resolveLoyaltyShopId($request);
        $resolved = $tokens->verifyAndResolve($startParam, $shopId);

        $response = [
            'valid' => true,
            'type' => $resolved['type'],
            'shopId' => $resolved['shopId'],
            'card' => $presenter->card($resolved['card'], $presenter->activeRules($shopId)),
        ];

        if ($resolved['order'] !== null) {
            $order = $resolved['order'];
            $response['receipt'] = [
                'orderId' => $order->id,
                'invoice' => $order->invoice,
                'total' => (float) $order->total,
                'loyaltyDiscount' => (float) ($order->loyalty_discount ?? 0),
                'createdAt' => $order->created_at?->toISOString(),
            ];
        }

        return response()->json($response);
    }

    /**
     * Verified Telegram Bot webhook per shop slug.
     * Validates X-Telegram-Bot-Api-Secret-Token against the shop's configured secret (if set)
     * or platform secret via hash_equals. Handles start=bind_<token> and start=rcpt_<token>.
     */
    public function webhook(
        Request $request,
        string $slug,
        LoyaltyTokenService $tokens,
        LoyaltyDispatchService $dispatch,
        TelegramMessenger $telegram,
    ): JsonResponse {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        $expectedSecret = trim((string) ($shop->decryptedCustomerBotWebhookSecret() ?? config('services.telegram.webhook_secret', '')));
        if ($expectedSecret !== '') {
            $providedSecret = (string) $request->header('X-Telegram-Bot-Api-Secret-Token', '');
            if (! hash_equals($expectedSecret, $providedSecret)) {
                return response()->json(['message' => 'Invalid webhook secret.'], 403);
            }
        }

        $message = $request->input('message');
        $text = is_array($message) ? trim((string) ($message['text'] ?? '')) : '';
        $chatId = is_array($message) ? (string) ($message['chat']['id'] ?? '') : '';
        $username = is_array($message) ? ($message['chat']['username'] ?? null) : null;

        if ($text === '' || $chatId === '') {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        if (! preg_match('/^\/start(?:@\w+)?\s+((?:bind|rcpt)_[A-Za-z0-9_]+)$/i', $text, $matches)) {
            return response()->json(['ok' => true, 'ignored' => true]);
        }

        $startParam = $matches[1];
        if (str_starts_with(strtolower($startParam), 'bind_')) {
            $result = $tokens->completeBinding(
                $startParam,
                $chatId,
                is_string($username) ? $username : null,
                LoyaltyTelegramBinding::VIA_BOT_START,
                (int) $shop->id,
            );
            $card = $result['card'];
            $telegram->sendViaCustomerBot(
                $chatId,
                "{$shop->name}: Your Telegram is now linked to loyalty card {$card->member_code} ({$card->name}).",
                $shop,
            );

            return response()->json(['ok' => true, 'action' => 'bound', 'cardId' => $card->id]);
        }

        $resolved = $tokens->verifyAndResolve($startParam, (int) $shop->id);
        if ($resolved['order'] !== null) {
            $telegram->sendViaCustomerBot(
                $chatId,
                $dispatch->formatReceiptMessage($shop, $resolved['card'], $resolved['order']),
                $shop,
            );

            return response()->json(['ok' => true, 'action' => 'receipt_sent', 'orderId' => $resolved['order']->id]);
        }

        return response()->json(['ok' => true, 'ignored' => true]);
    }

    /**
     * Verified Telegram Mini App binding using HMAC-SHA256 initData validation against the shop's bot token.
     */
    public function miniAppBind(
        Request $request,
        LoyaltyTokenService $tokens,
        TelegramMessenger $telegram,
    ): JsonResponse {
        $data = $request->validate([
            'initData' => ['required', 'string', 'max:4096'],
            'startParam' => ['nullable', 'string', 'max:80'],
        ]);

        $rawStartParam = trim((string) ($data['startParam'] ?? ''));
        $shopId = $rawStartParam !== '' ? $tokens->peekShopId($rawStartParam) : null;
        if (! $shopId) {
            return response()->json(['message' => 'Invalid or missing loyalty bind token.'], 403);
        }

        $shop = Shop::query()->find($shopId);
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        $botToken = $telegram->customerBotToken($shop);
        if (! $botToken) {
            return response()->json(['message' => 'Customer bot is not configured or enabled for this shop (Pro plan required).'], 422);
        }

        $verified = $tokens->verifyMiniAppInitData($data['initData'], $botToken);
        if ($verified === null) {
            return response()->json(['message' => 'Invalid Telegram Mini App signature.'], 403);
        }

        $effectiveStartParam = $rawStartParam !== '' ? $rawStartParam : (string) ($verified['startParam'] ?? '');
        $result = $tokens->completeBinding(
            $effectiveStartParam,
            $verified['userId'],
            $verified['username'],
            LoyaltyTelegramBinding::VIA_MINI_APP,
            (int) $shop->id,
        );

        return response()->json([
            'ok' => true,
            'shopId' => $shop->id,
            'cardId' => $result['card']->id,
            'memberCode' => $result['card']->member_code ?: $result['card']->code,
            'telegramLinked' => true,
        ]);
    }

    private function resolveBotUsername(Shop $shop): string
    {
        if (! $shop->isPro()) {
            return '';
        }

        return ltrim(trim((string) ($shop->customer_bot_username ?? '')), '@');
    }
}
