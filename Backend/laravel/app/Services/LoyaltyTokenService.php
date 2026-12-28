<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyTelegramBinding;
use App\Models\Shop;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpKernel\Exception\HttpException;

class LoyaltyTokenService
{
    private const SIG_LENGTH = 16;

    /**
     * Issue a compact signed deep-link token (<= 64 chars for Telegram start= param).
     * Format: bind_{shopBase36}_{nonce24}_{sig16} or rcpt_{shopBase36}_{nonce24}_{sig16}
     *
     * @return array{startParam: string, token: string, expiresAt: string, binding: LoyaltyTelegramBinding}
     */
    public function createBindToken(Shop $shop, LoyaltyCard $card, ?User $createdBy = null, int $ttlMinutes = 30): array
    {
        if ((int) $card->shop_id !== (int) $shop->id) {
            throw new HttpException(403, 'Card does not belong to this shop.');
        }

        return $this->issueToken(
            $shop,
            $card,
            LoyaltyTelegramBinding::TYPE_BIND,
            null,
            $createdBy,
            max(1, min($ttlMinutes, 1440)),
        );
    }

    /**
     * @return array{startParam: string, token: string, expiresAt: string, binding: LoyaltyTelegramBinding}
     */
    public function createReceiptToken(Shop $shop, LoyaltyCard $card, CafeOrder $order, ?User $createdBy = null, int $ttlMinutes = 1440): array
    {
        if ((int) $card->shop_id !== (int) $shop->id || (int) $order->shop_id !== (int) $shop->id) {
            throw new HttpException(403, 'Order or card does not belong to this shop.');
        }

        return $this->issueToken(
            $shop,
            $card,
            LoyaltyTelegramBinding::TYPE_RECEIPT,
            (string) $order->id,
            $createdBy,
            max(1, min($ttlMinutes, 10080)),
        );
    }

    /**
     * @return array{startParam: string, token: string, expiresAt: string, binding: LoyaltyTelegramBinding}
     */
    private function issueToken(
        Shop $shop,
        LoyaltyCard $card,
        string $type,
        ?string $orderId,
        ?User $createdBy,
        int $ttlMinutes,
    ): array {
        $shopPart = base_convert((string) $shop->id, 10, 36);
        $nonce = Str::lower(bin2hex(random_bytes(12))); // 24 hex chars
        $signature = $this->sign($type, (int) $shop->id, $nonce);
        $token = "{$shopPart}_{$nonce}_{$signature}";
        $startParam = "{$type}_{$token}";
        $expiresAt = now()->addMinutes($ttlMinutes);

        $binding = LoyaltyTelegramBinding::withoutShopScope()->create([
            'shop_id' => $shop->id,
            'loyalty_card_id' => $card->id,
            'token_hash' => hash('sha256', $token),
            'token_type' => $type,
            'order_id' => $orderId,
            'expires_at' => $expiresAt,
            'created_by' => $createdBy?->id,
        ]);

        return [
            'startParam' => $startParam,
            'token' => $token,
            'expiresAt' => $expiresAt->toISOString(),
            'binding' => $binding,
        ];
    }

    /**
     * Verify HMAC signature, shop_id scope, expiry, and return resolved binding + card (+ order for rcpt).
     *
     * @return array{type: string, shopId: int, binding: LoyaltyTelegramBinding, card: LoyaltyCard, order: ?CafeOrder}
     */
    public function verifyAndResolve(string $startParam, ?int $expectedShopId = null, bool $requireUnused = false): array
    {
        $parsed = $this->parseStartParam($startParam);
        if ($parsed === null) {
            throw new HttpException(403, 'Invalid loyalty deep-link token.');
        }

        ['type' => $type, 'shopId' => $tokenShopId, 'nonce' => $nonce, 'signature' => $sig, 'token' => $token] = $parsed;

        $expectedSig = $this->sign($type, $tokenShopId, $nonce);
        if (! hash_equals($expectedSig, $sig)) {
            throw new HttpException(403, 'Loyalty token signature is invalid.');
        }

        if ($expectedShopId !== null && $tokenShopId !== $expectedShopId) {
            throw new HttpException(403, 'This loyalty token belongs to a different shop.');
        }

        $binding = LoyaltyTelegramBinding::withoutShopScope()
            ->where('shop_id', $tokenShopId)
            ->where('token_hash', hash('sha256', $token))
            ->where('token_type', $type)
            ->first();

        if (! $binding) {
            throw new HttpException(404, 'Loyalty deep-link token was not found for this shop.');
        }

        if ($binding->expires_at && $binding->expires_at->isPast()) {
            throw new HttpException(410, 'This loyalty link has expired. Ask staff to generate a new link.');
        }

        if ($requireUnused && $binding->used_at !== null) {
            throw new HttpException(409, 'This loyalty bind link has already been used.');
        }

        $card = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $tokenShopId)
            ->whereKey($binding->loyalty_card_id)
            ->first();

        if (! $card) {
            throw new HttpException(404, 'The loyalty card for this link no longer exists in this shop.');
        }

        $order = null;
        if ($type === LoyaltyTelegramBinding::TYPE_RECEIPT && filled($binding->order_id)) {
            $order = CafeOrder::withoutShopScope()
                ->with('items')
                ->where('shop_id', $tokenShopId)
                ->whereKey($binding->order_id)
                ->first();

            if (! $order) {
                throw new HttpException(404, 'The receipt order was not found in this shop.');
            }
        }

        return [
            'type' => $type,
            'shopId' => $tokenShopId,
            'binding' => $binding,
            'card' => $card,
            'order' => $order,
        ];
    }

    /**
     * Atomically bind a verified numeric Telegram chat ID to the card encoded in a bind_<token> deep link.
     *
     * @return array{card: LoyaltyCard, binding: LoyaltyTelegramBinding, shopId: int}
     */
    public function completeBinding(
        string $startParam,
        string $telegramChatId,
        ?string $telegramUsername,
        string $verifiedVia,
        ?int $expectedShopId = null,
    ): array {
        $chatId = trim($telegramChatId);
        if (! preg_match('/^-?\d{5,20}$/', $chatId)) {
            throw new HttpException(422, 'Telegram chat ID must be a verified numeric ID from Telegram.');
        }

        $resolved = $this->verifyAndResolve($startParam, $expectedShopId, true);
        if ($resolved['type'] !== LoyaltyTelegramBinding::TYPE_BIND) {
            throw new HttpException(403, 'Only a bind token can link a Telegram account.');
        }

        $shopId = $resolved['shopId'];

        return DB::transaction(function () use ($resolved, $shopId, $chatId, $telegramUsername, $verifiedVia): array {
            $binding = LoyaltyTelegramBinding::withoutShopScope()
                ->where('shop_id', $shopId)
                ->whereKey($resolved['binding']->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($binding->used_at !== null) {
                throw new HttpException(409, 'This loyalty bind link has already been used.');
            }

            $card = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shopId)
                ->whereKey($binding->loyalty_card_id)
                ->lockForUpdate()
                ->firstOrFail();

            $duplicate = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shopId)
                ->where('telegram_chat_id', $chatId)
                ->whereKeyNot($card->id)
                ->exists();

            if ($duplicate) {
                throw new HttpException(409, 'This Telegram account is already linked to another loyalty card in this shop.');
            }

            $cleanUsername = filled($telegramUsername) ? ltrim(trim((string) $telegramUsername), '@') : null;
            $binding->forceFill([
                'telegram_chat_id' => $chatId,
                'telegram_username' => $cleanUsername !== '' ? mb_substr((string) $cleanUsername, 0, 64) : null,
                'verified_via' => $verifiedVia,
                'used_at' => now(),
            ])->save();

            $card->forceFill([
                'telegram_chat_id' => $chatId,
            ])->save();

            ActivityLogger::record('loyalty_telegram_bound', null, 'loyalty_card', $card->id, [
                'verifiedVia' => $verifiedVia,
                'bindingId' => $binding->id,
            ], null, $shopId);

            return [
                'card' => $card->refresh(),
                'binding' => $binding->refresh(),
                'shopId' => $shopId,
            ];
        });
    }

    /**
     * Validate Telegram Mini App initData using the shop's Telegram bot token.
     *
     * @return array{userId: string, username: ?string, startParam: ?string}|null
     */
    public function verifyMiniAppInitData(string $initData, string $botToken, int $maxAgeSeconds = 86400): ?array
    {
        if (trim($initData) === '' || trim($botToken) === '') {
            return null;
        }

        parse_str($initData, $params);
        $receivedHash = (string) ($params['hash'] ?? '');
        if ($receivedHash === '' || ! ctype_xdigit($receivedHash)) {
            return null;
        }
        unset($params['hash']);

        $authDate = (int) ($params['auth_date'] ?? 0);
        if ($authDate <= 0 || abs(time() - $authDate) > $maxAgeSeconds) {
            return null;
        }

        ksort($params);
        $lines = [];
        foreach ($params as $key => $value) {
            $lines[] = "{$key}={$value}";
        }
        $dataCheckString = implode("\n", $lines);

        $secretKey = hash_hmac('sha256', trim($botToken), 'WebAppData', true);
        $computedHash = hash_hmac('sha256', $dataCheckString, $secretKey);

        if (! hash_equals($computedHash, strtolower($receivedHash))) {
            return null;
        }

        $userData = isset($params['user']) ? json_decode((string) $params['user'], true) : null;
        if (! is_array($userData) || empty($userData['id']) || ! preg_match('/^\d{5,20}$/', (string) $userData['id'])) {
            return null;
        }

        return [
            'userId' => (string) $userData['id'],
            'username' => isset($userData['username']) ? (string) $userData['username'] : null,
            'startParam' => isset($params['start_param']) ? (string) $params['start_param'] : null,
        ];
    }

    /**
     * Extract shopId from a syntactically valid startParam without requiring DB lookup.
     */
    public function peekShopId(string $startParam): ?int
    {
        $parsed = $this->parseStartParam($startParam);

        return $parsed['shopId'] ?? null;
    }

    /**
     * @return array{type: string, shopId: int, nonce: string, signature: string, token: string}|null
     */
    private function parseStartParam(string $startParam): ?array
    {
        $trimmed = trim($startParam);
        if (! preg_match('/^(bind|rcpt)_(([0-9a-z]+)_([0-9a-f]{24})_([0-9a-f]{'.self::SIG_LENGTH.'}))$/', $trimmed, $m)) {
            return null;
        }

        $shopId = (int) base_convert($m[3], 36, 10);
        if ($shopId <= 0) {
            return null;
        }

        return [
            'type' => $m[1],
            'token' => $m[2],
            'shopId' => $shopId,
            'nonce' => $m[4],
            'signature' => $m[5],
        ];
    }

    private function sign(string $type, int $shopId, string $nonce): string
    {
        $key = (string) config('app.key');
        if (str_starts_with($key, 'base64:')) {
            $decoded = base64_decode(substr($key, 7), true);
            if ($decoded !== false) {
                $key = $decoded;
            }
        }

        return substr(hash_hmac('sha256', "{$type}:{$shopId}:{$nonce}", $key), 0, self::SIG_LENGTH);
    }
}
