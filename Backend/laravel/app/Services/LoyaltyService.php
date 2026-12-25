<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyVisit;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class LoyaltyService
{
    public function __construct(private readonly TelegramMessenger $telegram) {}

    /**
     * Record a visit (and how much the customer spent) then evaluate the reward rules.
     *
     * @return array{visit: LoyaltyVisit, rewards: Collection<int, LoyaltyReward>, duplicate: bool}
     */
    public function recordVisit(
        LoyaltyCard $card,
        float $amount,
        ?User $recordedBy,
        ?CafeOrder $order = null,
        ?string $note = null,
        bool $resetCycleAfter = false,
        ?string $clientRequestId = null,
    ): array {
        $safeAmount = round(max(0, min($amount, 9_999_999.99)), 2);
        $requestKey = filled($clientRequestId) ? trim($clientRequestId) : null;

        return DB::transaction(function () use ($card, $safeAmount, $recordedBy, $order, $note, $resetCycleAfter, $requestKey): array {
            $lockedCard = LoyaltyCard::query()->lockForUpdate()->findOrFail($card->id);

            if ($requestKey !== null) {
                $existingVisit = LoyaltyVisit::query()
                    ->where('client_request_id', $requestKey)
                    ->first();
                if ($existingVisit) {
                    abort_unless($existingVisit->loyalty_card_id === $lockedCard->id, 409, 'This visit request was already used.');

                    return ['visit' => $existingVisit, 'rewards' => collect(), 'duplicate' => true];
                }
            }

            $visit = LoyaltyVisit::query()->create([
                'loyalty_card_id' => $lockedCard->id,
                'order_id' => $order?->id,
                'client_request_id' => $requestKey,
                'amount' => $safeAmount,
                'note' => $note,
                'recorded_by' => $recordedBy?->id,
                'visited_at' => now(),
            ]);

            if ($resetCycleAfter) {
                $lockedCard->forceFill([
                    'total_visits' => $lockedCard->total_visits + 1,
                    'total_spent' => round($lockedCard->total_spent + $safeAmount, 2),
                    'cycle_visits' => 0,
                    'cycle_spend' => 0,
                ])->save();

                ActivityLogger::record('award_points', $recordedBy, 'loyalty_card', $lockedCard->id, [
                    'visitId' => $visit->id,
                    'amount' => $safeAmount,
                    'orderId' => $order?->id,
                    'rewardsIssued' => 0,
                    'cycleReset' => true,
                ]);

                return ['visit' => $visit, 'rewards' => collect(), 'duplicate' => false];
            }

            $lockedCard->forceFill([
                'total_visits' => $lockedCard->total_visits + 1,
                'cycle_visits' => $lockedCard->cycle_visits + 1,
                'total_spent' => round($lockedCard->total_spent + $safeAmount, 2),
                'cycle_spend' => round($lockedCard->cycle_spend + $safeAmount, 2),
            ])->save();

            $rewards = $this->evaluateRules($lockedCard);

            ActivityLogger::record('award_points', $recordedBy, 'loyalty_card', $lockedCard->id, [
                'visitId' => $visit->id,
                'amount' => $safeAmount,
                'orderId' => $order?->id,
                'rewardsIssued' => $rewards->count(),
            ]);

            return ['visit' => $visit, 'rewards' => $rewards, 'duplicate' => false];
        });
    }

    /** @return Collection<int, LoyaltyReward> */
    public function evaluateRules(LoyaltyCard $card): Collection
    {
        $rule = LoyaltyRule::query()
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
        return LoyaltyReward::query()->create([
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
        $reward->loadMissing(['card', 'rewardProduct']);
        $card = $reward->card;
        if (! $card) {
            return ['sent' => false, 'error' => 'The save points card no longer exists.'];
        }

        $result = $this->telegram->send((string) $card->telegram_chat_id, $this->rewardMessage($card, $reward));
        $reward->forceFill($result['sent']
            ? ['notified_at' => now(), 'notify_error' => null]
            : ['notify_error' => $result['error']])->save();

        return $result;
    }

    public function rewardMessage(LoyaltyCard $card, LoyaltyReward $reward): string
    {
        return implode("\n", [
            'Goodday Cafe save points',
            '',
            "Hi {$card->name}, you have earned a reward: {$reward->title}.",
            "Card code: {$card->code}",
            'Show your save points card at the counter on your next visit to use it.',
        ]);
    }

    /** @return array{reward: ?LoyaltyReward, sent: bool, error: ?string} */
    public function sendSpecialOffer(LoyaltyCard $card, string $message, ?array $rewardDefinition = null): array
    {
        $reward = $rewardDefinition
            ? $this->issueReward($card, $rewardDefinition, LoyaltyReward::SOURCE_SPECIAL_OFFER)
            : null;
        $lines = array_values(array_filter([
            trim($message),
            $reward ? "Your reward: {$reward->title}" : null,
            'Goodday Cafe save points · card '.$card->code,
        ]));
        $result = $this->telegram->send((string) $card->telegram_chat_id, implode("\n\n", $lines));

        if ($reward) {
            $reward->forceFill($result['sent']
                ? ['notified_at' => now(), 'notify_error' => null]
                : ['notify_error' => $result['error']])->save();
        }

        return ['reward' => $reward, 'sent' => $result['sent'], 'error' => $result['error']];
    }

    /**
     * Undo the loyalty effects of an order that is being deleted.
     */
    public function revertOrderEffects(CafeOrder $order): void
    {
        if (! $order->loyalty_card_id && ! $order->loyalty_reward_id) {
            return;
        }

        foreach (LoyaltyVisit::query()->where('order_id', $order->id)->get() as $visit) {
            $card = LoyaltyCard::query()->lockForUpdate()->find($visit->loyalty_card_id);
            if ($card) {
                $card->forceFill([
                    'total_visits' => max(0, $card->total_visits - 1),
                    'cycle_visits' => max(0, $card->cycle_visits - 1),
                    'total_spent' => max(0, round($card->total_spent - $visit->amount, 2)),
                    'cycle_spend' => max(0, round($card->cycle_spend - $visit->amount, 2)),
                ])->save();
            }
            $visit->delete();
        }

        if ($order->loyalty_reward_id) {
            LoyaltyReward::query()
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
