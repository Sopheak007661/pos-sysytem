<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyTransaction;
use App\Models\LoyaltyVisit;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class LoyaltyService
{
    public function __construct(private readonly TelegramMessenger $telegram) {}

    /**
     * Record a visit (and how much the customer spent), append an immutable loyalty_transactions row,
     * then evaluate the shop's active reward rules.
     *
     * @return array{visit: LoyaltyVisit, rewards: Collection<int, LoyaltyReward>, transaction: ?LoyaltyTransaction, duplicate: bool}
     */
    public function recordVisit(
        LoyaltyCard $card,
        float $amount,
        ?User $recordedBy,
        ?CafeOrder $order = null,
        ?string $note = null,
        bool $resetCycleAfter = false,
        ?string $clientRequestId = null,
        int $pointsToEarn = 1,
    ): array {
        $safeAmount = round(max(0, min($amount, 9_999_999.99)), 2);
        $safePoints = max(0, min($pointsToEarn, 10_000));
        $requestKey = filled($clientRequestId) ? trim($clientRequestId) : null;
        $shopId = (int) $card->shop_id;

        return DB::transaction(function () use ($card, $shopId, $safeAmount, $safePoints, $recordedBy, $order, $note, $resetCycleAfter, $requestKey): array {
            $lockedCard = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shopId)
                ->whereKey($card->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($requestKey !== null) {
                $existingVisit = LoyaltyVisit::withoutShopScope()
                    ->where('shop_id', $shopId)
                    ->where('client_request_id', $requestKey)
                    ->first();
                if ($existingVisit) {
                    abort_unless((int) $existingVisit->loyalty_card_id === (int) $lockedCard->id, 409, 'This visit request was already used.');

                    return ['visit' => $existingVisit, 'rewards' => collect(), 'transaction' => null, 'duplicate' => true];
                }
            }

            $visit = LoyaltyVisit::withoutShopScope()->create([
                'shop_id' => $shopId,
                'loyalty_card_id' => $lockedCard->id,
                'order_id' => $order?->id,
                'client_request_id' => $requestKey,
                'amount' => $safeAmount,
                'note' => $note,
                'recorded_by' => $recordedBy?->id,
                'visited_at' => now(),
            ]);

            $newBalance = (int) $lockedCard->points_balance + $safePoints;

            if ($resetCycleAfter) {
                $lockedCard->forceFill([
                    'total_visits' => $lockedCard->total_visits + 1,
                    'total_spent' => round($lockedCard->total_spent + $safeAmount, 2),
                    'cycle_visits' => 0,
                    'cycle_spend' => 0,
                    'points_balance' => $newBalance,
                ])->save();

                $transaction = LoyaltyTransaction::withoutShopScope()->create([
                    'shop_id' => $shopId,
                    'loyalty_card_id' => $lockedCard->id,
                    'order_id' => $order?->id,
                    'type' => LoyaltyTransaction::TYPE_EARN,
                    'points_delta' => $safePoints,
                    'amount' => $safeAmount,
                    'balance_after' => $newBalance,
                    'idempotency_key' => $requestKey ? "earn:{$requestKey}" : null,
                    'reference' => "visit:{$visit->id}",
                    'note' => $note,
                    'recorded_by' => $recordedBy?->id,
                    'created_at' => now(),
                ]);

                ActivityLogger::record('award_points', $recordedBy, 'loyalty_card', $lockedCard->id, [
                    'visitId' => $visit->id,
                    'transactionId' => $transaction->id,
                    'amount' => $safeAmount,
                    'pointsDelta' => $safePoints,
                    'orderId' => $order?->id,
                    'rewardsIssued' => 0,
                    'cycleReset' => true,
                ], null, $shopId);

                return ['visit' => $visit, 'rewards' => collect(), 'transaction' => $transaction, 'duplicate' => false];
            }

            $lockedCard->forceFill([
                'total_visits' => $lockedCard->total_visits + 1,
                'cycle_visits' => $lockedCard->cycle_visits + 1,
                'total_spent' => round($lockedCard->total_spent + $safeAmount, 2),
                'cycle_spend' => round($lockedCard->cycle_spend + $safeAmount, 2),
                'points_balance' => $newBalance,
            ])->save();

            $transaction = LoyaltyTransaction::withoutShopScope()->create([
                'shop_id' => $shopId,
                'loyalty_card_id' => $lockedCard->id,
                'order_id' => $order?->id,
                'type' => LoyaltyTransaction::TYPE_EARN,
                'points_delta' => $safePoints,
                'amount' => $safeAmount,
                'balance_after' => $newBalance,
                'idempotency_key' => $requestKey ? "earn:{$requestKey}" : null,
                'reference' => "visit:{$visit->id}",
                'note' => $note,
                'recorded_by' => $recordedBy?->id,
                'created_at' => now(),
            ]);

            $rewards = $this->evaluateRules($lockedCard);

            ActivityLogger::record('award_points', $recordedBy, 'loyalty_card', $lockedCard->id, [
                'visitId' => $visit->id,
                'transactionId' => $transaction->id,
                'amount' => $safeAmount,
                'pointsDelta' => $safePoints,
                'orderId' => $order?->id,
                'rewardsIssued' => $rewards->count(),
            ], null, $shopId);

            return ['visit' => $visit, 'rewards' => $rewards, 'transaction' => $transaction, 'duplicate' => false];
        });
    }

    /**
     * Redeem points from a shop-scoped loyalty card and write an immutable redeem transaction.
     *
     * @return array{card: LoyaltyCard, transaction: LoyaltyTransaction, duplicate: bool}
     */
    public function redeemPoints(
        LoyaltyCard $card,
        int $points,
        ?User $recordedBy,
        ?string $note = null,
        ?string $idempotencyKey = null,
        ?string $orderId = null,
    ): array {
        $safePoints = max(1, min($points, 100_000));
        $shopId = (int) $card->shop_id;
        $idemKey = filled($idempotencyKey) ? 'redeem:'.trim($idempotencyKey) : null;

        return DB::transaction(function () use ($card, $shopId, $safePoints, $recordedBy, $note, $idemKey, $orderId): array {
            $lockedCard = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shopId)
                ->whereKey($card->id)
                ->lockForUpdate()
                ->firstOrFail();

            if ($idemKey !== null) {
                $existing = LoyaltyTransaction::withoutShopScope()
                    ->where('shop_id', $shopId)
                    ->where('idempotency_key', $idemKey)
                    ->first();
                if ($existing) {
                    abort_unless((int) $existing->loyalty_card_id === (int) $lockedCard->id, 409, 'This redeem request was already used.');

                    return ['card' => $lockedCard, 'transaction' => $existing, 'duplicate' => true];
                }
            }

            abort_if((int) $lockedCard->points_balance < $safePoints, 422, 'Insufficient loyalty points balance.');

            $newBalance = (int) $lockedCard->points_balance - $safePoints;
            $lockedCard->forceFill(['points_balance' => $newBalance])->save();

            $transaction = LoyaltyTransaction::withoutShopScope()->create([
                'shop_id' => $shopId,
                'loyalty_card_id' => $lockedCard->id,
                'order_id' => $orderId,
                'type' => LoyaltyTransaction::TYPE_REDEEM,
                'points_delta' => -$safePoints,
                'amount' => 0,
                'balance_after' => $newBalance,
                'idempotency_key' => $idemKey,
                'reference' => $orderId ? "order:{$orderId}" : 'manual_redeem',
                'note' => $note,
                'recorded_by' => $recordedBy?->id,
                'created_at' => now(),
            ]);

            ActivityLogger::record('redeem_points', $recordedBy, 'loyalty_card', $lockedCard->id, [
                'transactionId' => $transaction->id,
                'pointsDelta' => -$safePoints,
                'balanceAfter' => $newBalance,
            ], null, $shopId);

            return ['card' => $lockedCard->refresh(), 'transaction' => $transaction, 'duplicate' => false];
        });
    }

    /** @return Collection<int, LoyaltyReward> */
    public function evaluateRules(LoyaltyCard $card): Collection
    {
        $shopId = (int) $card->shop_id;
        $rule = LoyaltyRule::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with('rewardProduct')
            ->where('active', true)
            ->where('required_visits', '<=', $card->cycle_visits)
            ->where('required_spend', '<=', $card->cycle_spend)
            ->orderByDesc('required_spend')
            ->orderByDesc('required_visits')
            ->orderBy('id')
            ->first();

        if (! $rule) {
            return collect();
        }

        $reward = $this->issueReward($card, [
            'loyalty_rule_id' => $rule->id,
            'title' => $this->rewardTitle($rule->reward_type, $rule->reward_percent, $rule->rewardProduct?->name),
            'type' => $rule->reward_type,
            'percent' => $rule->reward_type === LoyaltyRule::REWARD_PERCENT ? $rule->reward_percent : null,
            'reward_product_id' => $rule->reward_type === LoyaltyRule::REWARD_FREE_PRODUCT ? $rule->reward_product_id : null,
        ], LoyaltyReward::SOURCE_RULE);

        // A reward starts a fresh cycle so the customer can earn the next one.
        $card->forceFill(['cycle_visits' => 0, 'cycle_spend' => 0])->save();

        return collect([$reward]);
    }

    /** @param array{loyalty_rule_id?: ?int, title: string, type: string, percent?: ?float, reward_product_id?: ?string} $definition */
    public function issueReward(LoyaltyCard $card, array $definition, string $source): LoyaltyReward
    {
        return LoyaltyReward::withoutShopScope()->create([
            'shop_id' => $card->shop_id,
            'loyalty_card_id' => $card->id,
            'loyalty_rule_id' => $definition['loyalty_rule_id'] ?? null,
            'title' => $definition['title'],
            'type' => $definition['type'],
            'percent' => $definition['percent'] ?? null,
            'reward_product_id' => $definition['reward_product_id'] ?? null,
            'source' => $source,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);
    }

    public function rewardTitle(string $type, ?float $percent, ?string $productName): string
    {
        if ($type === LoyaltyRule::REWARD_PERCENT) {
            $value = rtrim(rtrim(number_format((float) $percent, 2, '.', ''), '0'), '.');

            return "{$value}% discount";
        }

        return 'Free '.($productName ?: 'drink');
    }

    /** @param Collection<int, LoyaltyReward> $rewards */
    public function notifyRewards(Collection $rewards): void
    {
        foreach ($rewards as $reward) {
            try {
                $this->notifyReward($reward);
            } catch (\Throwable) {
                // Notification problems must never break the sale or the visit record.
            }
        }
    }

    /** @return array{sent: bool, error: ?string} */
    public function notifyReward(LoyaltyReward $reward): array
    {
        $reward->loadMissing(['card', 'rewardProduct', 'card.shop']);
        $card = $reward->card;
        if (! $card) {
            return ['sent' => false, 'error' => 'The save points card no longer exists.'];
        }

        $result = $this->telegram->send((string) $card->telegram_chat_id, $this->rewardMessage($card, $reward), $card->shop);
        $reward->forceFill($result['sent']
            ? ['notified_at' => now(), 'notify_error' => null]
            : ['notify_error' => $result['error']])->save();

        return $result;
    }

    public function rewardMessage(LoyaltyCard $card, LoyaltyReward $reward): string
    {
        $shopName = $card->shop?->name ?: 'Goodday Cafe';

        return implode("\n", [
            "{$shopName} save points",
            '',
            "Hi {$card->name}, you have earned a reward: {$reward->title}.",
            'Card code: '.($card->member_code ?: $card->code),
            'Show your save points card at the counter on your next visit to use it.',
        ]);
    }

    /** @return array{reward: ?LoyaltyReward, sent: bool, error: ?string} */
    public function sendSpecialOffer(LoyaltyCard $card, string $message, ?array $rewardDefinition = null): array
    {
        $card->loadMissing('shop');
        $shopName = $card->shop?->name ?: 'Goodday Cafe';
        $reward = $rewardDefinition
            ? $this->issueReward($card, $rewardDefinition, LoyaltyReward::SOURCE_SPECIAL_OFFER)
            : null;
        $lines = array_values(array_filter([
            trim($message),
            $reward ? "Your reward: {$reward->title}" : null,
            "{$shopName} save points · card ".($card->member_code ?: $card->code),
        ]));
        $result = $this->telegram->send((string) $card->telegram_chat_id, implode("\n\n", $lines), $card->shop);

        if ($reward) {
            $reward->forceFill($result['sent']
                ? ['notified_at' => now(), 'notify_error' => null]
                : ['notify_error' => $result['error']])->save();
        }

        return ['reward' => $reward, 'sent' => $result['sent'], 'error' => $result['error']];
    }

    /**
     * Undo the loyalty effects of an order that is being deleted (strictly scoped by shop_id),
     * writing an immutable reversal row to loyalty_transactions.
     */
    public function revertOrderEffects(CafeOrder $order): void
    {
        if (! $order->loyalty_card_id && ! $order->loyalty_reward_id) {
            return;
        }

        $shopId = (int) $order->shop_id;
        $visits = LoyaltyVisit::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('order_id', $order->id)
            ->get();

        foreach ($visits as $visit) {
            $card = LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shopId)
                ->lockForUpdate()
                ->find($visit->loyalty_card_id);
            if ($card) {
                $newBalance = max(0, (int) $card->points_balance - 1);
                $card->forceFill([
                    'total_visits' => max(0, $card->total_visits - 1),
                    'cycle_visits' => max(0, $card->cycle_visits - 1),
                    'total_spent' => max(0, round($card->total_spent - $visit->amount, 2)),
                    'cycle_spend' => max(0, round($card->cycle_spend - $visit->amount, 2)),
                    'points_balance' => $newBalance,
                ])->save();

                LoyaltyTransaction::withoutShopScope()->create([
                    'shop_id' => $shopId,
                    'loyalty_card_id' => $card->id,
                    'order_id' => (string) $order->id,
                    'type' => LoyaltyTransaction::TYPE_REVERSAL,
                    'points_delta' => -1,
                    'amount' => -$visit->amount,
                    'balance_after' => $newBalance,
                    'idempotency_key' => "reversal:visit:{$visit->id}",
                    'reference' => "order:{$order->id}",
                    'note' => 'Order voided/deleted reversal',
                    'recorded_by' => null,
                    'created_at' => now(),
                ]);
            }
            $visit->delete();
        }

        if ($order->loyalty_reward_id) {
            LoyaltyReward::withoutShopScope()
                ->where('shop_id', $shopId)
                ->whereKey($order->loyalty_reward_id)
                ->where('status', LoyaltyReward::STATUS_USED)
                ->update([
                    'status' => LoyaltyReward::STATUS_AVAILABLE,
                    'used_at' => null,
                    'order_id' => null,
                    'updated_at' => now(),
                ]);
        }
    }
}
