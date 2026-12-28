<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyDispatchLog;
use App\Models\Shop;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class LoyaltyDispatchService
{
    public function __construct(
        private readonly TelegramMessenger $telegram,
        private readonly LoyaltyTokenService $tokens,
    ) {}

    /**
     * Dispatch a first-time Card QR strictly separately from receipts.
     * Idempotent: once card_sent_at (for telegram) or card_printed_at (for print) is set,
     * OR on repeat orders, re-issuance is blocked (HTTP 409) and logged as status='blocked'.
     *
     * @return array{allowed: bool, status: string, httpCode: int, message: string, card: LoyaltyCard, log: LoyaltyDispatchLog}
     */
    public function dispatchCardQr(
        Shop $shop,
        LoyaltyCard $card,
        string $channel,
        ?User $actor = null,
        bool $isRepeatOrder = false,
        ?string $idempotencyKey = null,
    ): array {
        $safeChannel = $channel === LoyaltyDispatchLog::CHANNEL_PRINT
            ? LoyaltyDispatchLog::CHANNEL_PRINT
            : LoyaltyDispatchLog::CHANNEL_TELEGRAM;

        return DB::transaction(function () use ($shop, $card, $safeChannel, $actor, $isRepeatOrder, $idempotencyKey): array {
            $lockedCard = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shop->id)
                ->whereKey($card->id)
                ->lockForUpdate()
                ->firstOrFail();

            $alreadyDispatched = $safeChannel === LoyaltyDispatchLog::CHANNEL_TELEGRAM
                ? $lockedCard->card_sent_at !== null
                : $lockedCard->card_printed_at !== null;

            $repeatBlocked = $isRepeatOrder || $lockedCard->isRepeatCustomer();

            if ($alreadyDispatched || $repeatBlocked) {
                $reason = $alreadyDispatched
                    ? 'Loyalty card QR was already '.($safeChannel === LoyaltyDispatchLog::CHANNEL_TELEGRAM ? 'sent' : 'printed').'. Re-issuance is blocked; use Receipt dispatch for repeat orders.'
                    : 'Card QR dispatch is only allowed on first-time card creation. Use Receipt dispatch for repeat orders.';

                $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_BLOCKED, $reason, $actor, $this->dedupKey($idempotencyKey, 'blocked'));

                return [
                    'allowed' => false,
                    'status' => LoyaltyDispatchLog::STATUS_BLOCKED,
                    'httpCode' => 409,
                    'message' => $reason,
                    'card' => $lockedCard,
                    'log' => $log,
                ];
            }

            if ($safeChannel === LoyaltyDispatchLog::CHANNEL_PRINT) {
                $now = now();
                $affected = LoyaltyCard::withoutShopScope()
                    ->where('shop_id', $shop->id)
                    ->whereKey($lockedCard->id)
                    ->whereNull('card_printed_at')
                    ->update([
                        'card_printed_at' => $now,
                        'card_issued_at' => $lockedCard->card_issued_at ?? $now,
                        'updated_at' => $now,
                    ]);

                if ($affected === 0) {
                    $reason = 'Loyalty card QR was already printed.';
                    $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_BLOCKED, $reason, $actor, $this->dedupKey($idempotencyKey, 'blocked'));

                    return [
                        'allowed' => false,
                        'status' => LoyaltyDispatchLog::STATUS_BLOCKED,
                        'httpCode' => 409,
                        'message' => $reason,
                        'card' => $lockedCard->refresh(),
                        'log' => $log,
                    ];
                }

                $lockedCard->refresh();
                $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_PRINTED, null, $actor, $idempotencyKey, [
                    'memberCode' => $lockedCard->member_code ?: $lockedCard->code,
                    'cardQrToken' => $lockedCard->card_qr_token,
                ]);

                return [
                    'allowed' => true,
                    'status' => LoyaltyDispatchLog::STATUS_PRINTED,
                    'httpCode' => 200,
                    'message' => 'Loyalty card QR marked as printed.',
                    'card' => $lockedCard,
                    'log' => $log,
                ];
            }

            // Channel: Telegram
            $chatId = trim((string) ($lockedCard->telegram_chat_id ?? ''));
            if ($chatId === '' || ! preg_match('/^-?\d{5,20}$/', $chatId)) {
                $reason = 'Customer Telegram is not linked yet. Generate a verified bind link first.';
                $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_FAILED, $reason, $actor, null);

                return [
                    'allowed' => false,
                    'status' => LoyaltyDispatchLog::STATUS_FAILED,
                    'httpCode' => 422,
                    'message' => $reason,
                    'card' => $lockedCard,
                    'log' => $log,
                ];
            }

            $message = $this->formatCardQrMessage($shop, $lockedCard);
            $result = $this->telegram->send($chatId, $message, $shop);

            if (! $result['sent']) {
                $error = $result['error'] ?: 'Failed to send card QR to Telegram.';
                $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_FAILED, $error, $actor, null);

                return [
                    'allowed' => false,
                    'status' => LoyaltyDispatchLog::STATUS_FAILED,
                    'httpCode' => 502,
                    'message' => $error,
                    'card' => $lockedCard,
                    'log' => $log,
                ];
            }

            $now = now();
            $affected = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shop->id)
                ->whereKey($lockedCard->id)
                ->whereNull('card_sent_at')
                ->update([
                    'card_sent_at' => $now,
                    'card_issued_at' => $lockedCard->card_issued_at ?? $now,
                    'updated_at' => $now,
                ]);

            if ($affected === 0) {
                $reason = 'Loyalty card QR was already sent.';
                $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_BLOCKED, $reason, $actor, $this->dedupKey($idempotencyKey, 'blocked'));

                return [
                    'allowed' => false,
                    'status' => LoyaltyDispatchLog::STATUS_BLOCKED,
                    'httpCode' => 409,
                    'message' => $reason,
                    'card' => $lockedCard->refresh(),
                    'log' => $log,
                ];
            }

            $lockedCard->refresh();
            $log = $this->writeLog($shop, $lockedCard, null, LoyaltyDispatchLog::TYPE_CARD_QR, $safeChannel, LoyaltyDispatchLog::STATUS_SENT, null, $actor, $idempotencyKey, [
                'memberCode' => $lockedCard->member_code ?: $lockedCard->code,
            ]);

            return [
                'allowed' => true,
                'status' => LoyaltyDispatchLog::STATUS_SENT,
                'httpCode' => 200,
                'message' => 'Loyalty card QR sent to Telegram.',
                'card' => $lockedCard,
                'log' => $log,
            ];
        });
    }

    /**
     * Dispatch a Receipt ONLY (never re-sends or re-prints Card QR).
     *
     * @return array{allowed: bool, status: string, httpCode: int, message: string, receiptStartParam: ?string, log: LoyaltyDispatchLog}
     */
    public function dispatchReceipt(
        Shop $shop,
        LoyaltyCard $card,
        CafeOrder $order,
        string $channel,
        ?User $actor = null,
        ?string $idempotencyKey = null,
    ): array {
        if ((int) $card->shop_id !== (int) $shop->id || (int) $order->shop_id !== (int) $shop->id) {
            abort(403, 'Order or card does not belong to this shop.');
        }

        $safeChannel = $channel === LoyaltyDispatchLog::CHANNEL_PRINT
            ? LoyaltyDispatchLog::CHANNEL_PRINT
            : LoyaltyDispatchLog::CHANNEL_TELEGRAM;

        if ($idempotencyKey !== null) {
            $existing = LoyaltyDispatchLog::withoutShopScope()
                ->where('shop_id', $shop->id)
                ->where('idempotency_key', $idempotencyKey)
                ->first();
            if ($existing) {
                return [
                    'allowed' => true,
                    'status' => $existing->status,
                    'httpCode' => 200,
                    'message' => 'Receipt already dispatched for this request.',
                    'receiptStartParam' => null,
                    'log' => $existing,
                ];
            }
        }

        $tokenInfo = $this->tokens->createReceiptToken($shop, $card, $order, $actor);

        if ($safeChannel === LoyaltyDispatchLog::CHANNEL_PRINT) {
            $log = $this->writeLog($shop, $card, (string) $order->id, LoyaltyDispatchLog::TYPE_RECEIPT, $safeChannel, LoyaltyDispatchLog::STATUS_PRINTED, null, $actor, $idempotencyKey, [
                'invoice' => $order->invoice,
                'total' => (float) $order->total,
                'receiptStartParam' => $tokenInfo['startParam'],
            ]);

            return [
                'allowed' => true,
                'status' => LoyaltyDispatchLog::STATUS_PRINTED,
                'httpCode' => 200,
                'message' => 'Receipt print recorded.',
                'receiptStartParam' => $tokenInfo['startParam'],
                'log' => $log,
            ];
        }

        $chatId = trim((string) ($card->telegram_chat_id ?? ''));
        if ($chatId === '' || ! preg_match('/^-?\d{5,20}$/', $chatId)) {
            $reason = 'Customer Telegram is not linked yet. Generate a verified bind link first.';
            $log = $this->writeLog($shop, $card, (string) $order->id, LoyaltyDispatchLog::TYPE_RECEIPT, $safeChannel, LoyaltyDispatchLog::STATUS_FAILED, $reason, $actor, null);

            return [
                'allowed' => false,
                'status' => LoyaltyDispatchLog::STATUS_FAILED,
                'httpCode' => 422,
                'message' => $reason,
                'receiptStartParam' => $tokenInfo['startParam'],
                'log' => $log,
            ];
        }

        $message = $this->formatReceiptMessage($shop, $card, $order);
        $result = $this->telegram->send($chatId, $message, $shop);

        if (! $result['sent']) {
            $error = $result['error'] ?: 'Failed to send receipt to Telegram.';
            $log = $this->writeLog($shop, $card, (string) $order->id, LoyaltyDispatchLog::TYPE_RECEIPT, $safeChannel, LoyaltyDispatchLog::STATUS_FAILED, $error, $actor, null);

            return [
                'allowed' => false,
                'status' => LoyaltyDispatchLog::STATUS_FAILED,
                'httpCode' => 502,
                'message' => $error,
                'receiptStartParam' => $tokenInfo['startParam'],
                'log' => $log,
            ];
        }

        $log = $this->writeLog($shop, $card, (string) $order->id, LoyaltyDispatchLog::TYPE_RECEIPT, $safeChannel, LoyaltyDispatchLog::STATUS_SENT, null, $actor, $idempotencyKey, [
            'invoice' => $order->invoice,
            'total' => (float) $order->total,
        ]);

        return [
            'allowed' => true,
            'status' => LoyaltyDispatchLog::STATUS_SENT,
            'httpCode' => 200,
            'message' => 'Receipt sent to Telegram.',
            'receiptStartParam' => $tokenInfo['startParam'],
            'log' => $log,
        ];
    }

    public function formatCardQrMessage(Shop $shop, LoyaltyCard $card): string
    {
        $memberCode = $card->member_code ?: $card->code;

        return implode("\n", [
            "{$shop->name} — Loyalty Card",
            '',
            "Hello {$card->name}, your loyalty card is ready!",
            "Member Code: {$memberCode}",
            "Card QR Token: {$card->card_qr_token}",
            '',
            'Show this code at the counter on your visits to earn points and rewards.',
        ]);
    }

    public function formatReceiptMessage(Shop $shop, LoyaltyCard $card, CafeOrder $order): string
    {
        $memberCode = $card->member_code ?: $card->code;
        $total = number_format((float) $order->total, 2, '.', '');
        $discount = number_format((float) ($order->loyalty_discount ?? 0), 2, '.', '');
        $lines = [
            "{$shop->name} — Receipt",
            "Invoice: {$order->invoice}",
            "Date: ".($order->created_at?->timezone('Asia/Phnom_Penh')->format('Y-m-d H:i') ?: now('Asia/Phnom_Penh')->format('Y-m-d H:i')),
            "Member: {$card->name} ({$memberCode})",
            "Total: \${$total}",
        ];
        if ((float) ($order->loyalty_discount ?? 0) > 0) {
            $lines[] = "Loyalty Discount: -\${$discount}";
        }
        $lines[] = "Points Balance: {$card->points_balance}";
        $lines[] = 'Thank you for visiting!';

        return implode("\n", $lines);
    }

    private function writeLog(
        Shop $shop,
        LoyaltyCard $card,
        ?string $orderId,
        string $dispatchType,
        string $channel,
        string $status,
        ?string $error,
        ?User $actor,
        ?string $idempotencyKey,
        ?array $summary = null,
    ): LoyaltyDispatchLog {
        return LoyaltyDispatchLog::withoutShopScope()->create([
            'shop_id' => $shop->id,
            'loyalty_card_id' => $card->id,
            'order_id' => $orderId,
            'dispatch_type' => $dispatchType,
            'channel' => $channel,
            'status' => $status,
            'idempotency_key' => $idempotencyKey,
            'error' => $error !== null ? mb_substr($error, 0, 255) : null,
            'payload_summary' => $summary,
            'dispatched_by' => $actor?->id,
            'dispatched_at' => now(),
        ]);
    }

    private function dedupKey(?string $key, string $suffix): ?string
    {
        if ($key === null || trim($key) === '') {
            return null;
        }

        return mb_substr(trim($key).':'.$suffix.':'.uniqid(), 0, 120);
    }
}
