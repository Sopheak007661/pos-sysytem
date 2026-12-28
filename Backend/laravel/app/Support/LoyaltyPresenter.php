<?php

namespace App\Support;

use App\Models\LoyaltyCard;
use App\Models\LoyaltyDispatchLog;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyTransaction;
use App\Models\LoyaltyVisit;
use App\Services\LoyaltyService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

class LoyaltyPresenter
{
    public function __construct(private readonly LoyaltyService $loyalty) {}

    /** @return Collection<int, LoyaltyRule> */
    public function activeRules(?int $shopId = null): Collection
    {
        return LoyaltyRule::withoutShopScope()
            ->when($shopId !== null, fn ($q) => $q->where('shop_id', $shopId))
            ->with('rewardProduct')
            ->where('active', true)
            ->orderBy('required_spend')
            ->orderBy('required_visits')
            ->orderBy('id')
            ->get();
    }

    /** @param Collection<int, LoyaltyRule>|null $activeRules */
    public function card(LoyaltyCard $card, ?Collection $activeRules = null): array
    {
        if ($card->relationLoaded('rewards')) {
            $card->rewards->loadMissing(['rewardProduct', 'rule']);
            $rawAvailable = $card->rewards->where('status', LoyaltyReward::STATUS_AVAILABLE)->values();
        } else {
            $rawAvailable = $card->rewards()
                ->where('shop_id', $card->shop_id)
                ->where('status', LoyaltyReward::STATUS_AVAILABLE)
                ->with(['rewardProduct', 'rule'])
                ->get();
        }

        $activeRules = $activeRules ?? $this->activeRules((int) $card->shop_id);
        [$expiredRewards, $activeRewards] = $rawAvailable->partition(fn (LoyaltyReward $reward) => $reward->isExpiredRuleReward());
        $activeRewards = $activeRewards->values();
        $expiredRewards = $expiredRewards->values();
        $nextReward = $this->nextReward($card, $activeRules);
        $isRepeat = $card->isRepeatCustomer();
        $telegramLinked = filled($card->telegram_chat_id) && preg_match('/^-?\d{5,20}$/', (string) $card->telegram_chat_id) === 1;

        return [
            'id' => $card->id,
            'shopId' => $card->shop_id,
            'code' => $card->code,
            'memberCode' => $card->member_code ?: $card->code,
            'cardQrToken' => $card->card_qr_token,
            'name' => $card->name,
            'phone' => $card->phone,
            'telegramChatId' => $card->telegram_chat_id,
            'telegramLinked' => $telegramLinked,
            'note' => $card->note,
            'totalVisits' => $card->total_visits,
            'totalSpent' => (float) $card->total_spent,
            'cycleVisits' => $card->cycle_visits,
            'cycleSpend' => (float) $card->cycle_spend,
            'pointsBalance' => (int) ($card->points_balance ?? 0),
            'cardIssuedAt' => $card->card_issued_at?->toISOString(),
            'cardSentAt' => $card->card_sent_at?->toISOString(),
            'cardPrintedAt' => $card->card_printed_at?->toISOString(),
            'isRepeatCustomer' => $isRepeat,
            'canSendCard' => ! $isRepeat && $card->card_sent_at === null && $telegramLinked,
            'canPrintCard' => ! $isRepeat && $card->card_printed_at === null,
            'hasActiveRules' => $activeRules->isNotEmpty(),
            'isExpiredCard' => $activeRules->isEmpty(),
            'availableRewards' => $activeRewards->map(fn (LoyaltyReward $reward) => $this->reward($reward))->values()->all(),
            'availableRewardCount' => $activeRewards->count(),
            'expiredRewards' => $expiredRewards->map(fn (LoyaltyReward $reward) => $this->reward($reward))->values()->all(),
            'hasExpiredPromotion' => $expiredRewards->isNotEmpty(),
            'nextReward' => $nextReward,
            'lastVisitAt' => $this->lastVisitAt($card),
            'createdAt' => $card->created_at?->toISOString(),
            'updatedAt' => $card->updated_at?->toISOString(),
        ];
    }

    /** @param Collection<int, LoyaltyRule> $activeRules */
    public function nextReward(LoyaltyCard $card, Collection $activeRules): ?array
    {
        $rule = $activeRules->first(fn (LoyaltyRule $rule) => $card->cycle_visits < $rule->required_visits || $card->cycle_spend < $rule->required_spend)
            ?? $activeRules->first();
        if (! $rule) {
            return null;
        }

        return [
            'ruleId' => $rule->id,
            'name' => $rule->name,
            'requiredVisits' => $rule->required_visits,
            'requiredSpend' => (float) $rule->required_spend,
            'rewardTitle' => $this->loyalty->rewardTitle($rule->reward_type, $rule->reward_percent, $rule->rewardProduct?->name),
            'isComplete' => $card->cycle_visits >= $rule->required_visits && $card->cycle_spend >= $rule->required_spend,
        ];
    }

    public function reward(LoyaltyReward $reward): array
    {
        $product = $reward->rewardProduct;

        return [
            'id' => $reward->id,
            'cardId' => $reward->loyalty_card_id,
            'title' => $reward->title,
            'type' => $reward->type,
            'percent' => $reward->percent,
            'rewardProductId' => $reward->reward_product_id,
            'rewardProduct' => $product ? ['id' => $product->id, 'name' => $product->name, 'price' => (float) $product->price] : null,
            'source' => $reward->source,
            'status' => $reward->status,
            'isExpired' => $reward->isExpiredRuleReward(),
            'issuedAt' => $reward->issued_at?->toISOString(),
            'usedAt' => $reward->used_at?->toISOString(),
            'orderId' => $reward->order_id,
            'notifiedAt' => $reward->notified_at?->toISOString(),
            'notifyError' => $reward->notify_error,
        ];
    }

    public function visit(LoyaltyVisit $visit): array
    {
        return [
            'id' => $visit->id,
            'amount' => (float) $visit->amount,
            'note' => $visit->note,
            'orderId' => $visit->order_id,
            'recordedBy' => $visit->recordedBy?->name,
            'visitedAt' => $visit->visited_at?->toISOString(),
        ];
    }

    public function transaction(LoyaltyTransaction $tx): array
    {
        return [
            'id' => $tx->id,
            'cardId' => $tx->loyalty_card_id,
            'orderId' => $tx->order_id,
            'type' => $tx->type,
            'pointsDelta' => (int) $tx->points_delta,
            'amount' => (float) $tx->amount,
            'balanceAfter' => (int) $tx->balance_after,
            'reference' => $tx->reference,
            'note' => $tx->note,
            'recordedBy' => $tx->recordedBy?->name,
            'createdAt' => $tx->created_at?->toISOString(),
        ];
    }

    public function dispatchLog(LoyaltyDispatchLog $log): array
    {
        return [
            'id' => $log->id,
            'cardId' => $log->loyalty_card_id,
            'orderId' => $log->order_id,
            'dispatchType' => $log->dispatch_type,
            'channel' => $log->channel,
            'status' => $log->status,
            'error' => $log->error,
            'dispatchedBy' => $log->dispatchedBy?->name,
            'dispatchedAt' => $log->dispatched_at?->toISOString(),
        ];
    }

    public function rule(LoyaltyRule $rule): array
    {
        $product = $rule->rewardProduct;

        return [
            'id' => $rule->id,
            'name' => $rule->name,
            'requiredVisits' => $rule->required_visits,
            'requiredSpend' => (float) $rule->required_spend,
            'rewardType' => $rule->reward_type,
            'rewardPercent' => $rule->reward_percent,
            'rewardProductId' => $rule->reward_product_id,
            'rewardProduct' => $product ? ['id' => $product->id, 'name' => $product->name, 'price' => (float) $product->price, 'available' => (bool) $product->available] : null,
            'rewardTitle' => $this->loyalty->rewardTitle($rule->reward_type, $rule->reward_percent, $product?->name),
            'active' => (bool) $rule->active,
            'createdAt' => $rule->created_at?->toISOString(),
            'updatedAt' => $rule->updated_at?->toISOString(),
        ];
    }

    private function lastVisitAt(LoyaltyCard $card): ?string
    {
        $value = $card->getAttribute('visits_max_visited_at');
        if (blank($value)) {
            return null;
        }

        return CarbonImmutable::parse((string) $value, config('app.timezone'))->toISOString();
    }
}
