<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyVisit;
use App\Services\TelegramMessenger;
use App\Support\CafeTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LoyaltyDashboardController extends Controller
{
    use ResolvesLoyaltyShop;

    public function summary(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can view save points analytics.');
        $shop = $this->resolveLoyaltyShop($request);
        $shopId = (int) $shop->id;

        [$todayStart, $tomorrowStart] = app(CafeTime::class)->utcBoundsForDate();
        $todayVisits = LoyaltyVisit::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('visited_at', '>=', $todayStart)
            ->where('visited_at', '<', $tomorrowStart);

        $customersPage = max(1, $request->integer('customersPage', 1));
        $visitsPage = max(1, $request->integer('visitsPage', 1));
        $rewardsPage = max(1, $request->integer('rewardsPage', 1));

        $topCustomersPaginator = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->orderByDesc('total_spent')
            ->orderByDesc('total_visits')
            ->paginate(10, ['*'], 'customersPage', $customersPage);

        $recentVisitsPaginator = LoyaltyVisit::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with('card:id,name,code,member_code')
            ->orderByDesc('visited_at')
            ->orderByDesc('id')
            ->paginate(10, ['*'], 'visitsPage', $visitsPage);

        $recentRewardsPaginator = LoyaltyReward::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with('card:id,name,code,member_code')
            ->orderByDesc('issued_at')
            ->orderByDesc('id')
            ->paginate(10, ['*'], 'rewardsPage', $rewardsPage);

        $topCustomers = collect($topCustomersPaginator->items())
            ->map(fn (LoyaltyCard $card): array => [
                'id' => $card->id,
                'code' => $card->member_code ?: $card->code,
                'name' => $card->name,
                'phone' => $card->phone,
                'totalVisits' => $card->total_visits,
                'totalSpent' => (float) $card->total_spent,
                'pointsBalance' => (int) ($card->points_balance ?? 0),
            ])
            ->values();

        $recentVisits = collect($recentVisitsPaginator->items())
            ->map(fn (LoyaltyVisit $visit): array => [
                'id' => $visit->id,
                'cardId' => $visit->loyalty_card_id,
                'customerName' => $visit->card?->name,
                'cardCode' => $visit->card?->member_code ?: $visit->card?->code,
                'amount' => (float) $visit->amount,
                'visitedAt' => $visit->visited_at?->toISOString(),
            ])
            ->values();

        $recentRewards = collect($recentRewardsPaginator->items())
            ->map(fn (LoyaltyReward $reward): array => [
                'id' => $reward->id,
                'customerName' => $reward->card?->name,
                'cardCode' => $reward->card?->member_code ?: $reward->card?->code,
                'title' => $reward->title,
                'status' => $reward->status,
                'source' => $reward->source,
                'issuedAt' => $reward->issued_at?->toISOString(),
            ])
            ->values();

        return response()->json([
            'loyaltyEnabled' => $shop->loyalty_enabled === null ? true : (bool) $shop->loyalty_enabled,
            'customerCount' => LoyaltyCard::withoutShopScope()->where('shop_id', $shopId)->count(),
            'customersWithVisits' => LoyaltyCard::withoutShopScope()->where('shop_id', $shopId)->where('total_visits', '>', 0)->count(),
            'totalVisits' => (int) LoyaltyCard::withoutShopScope()->where('shop_id', $shopId)->sum('total_visits'),
            'visitsToday' => (clone $todayVisits)->count(),
            'spendToday' => (float) (clone $todayVisits)->sum('amount'),
            'totalSpent' => (float) LoyaltyCard::withoutShopScope()->where('shop_id', $shopId)->sum('total_spent'),
            'rewardsAvailable' => LoyaltyReward::withoutShopScope()->where('shop_id', $shopId)->where('status', LoyaltyReward::STATUS_AVAILABLE)->count(),
            'rewardsUsed' => LoyaltyReward::withoutShopScope()->where('shop_id', $shopId)->where('status', LoyaltyReward::STATUS_USED)->count(),
            'rewardDiscountTotal' => (float) CafeOrder::withoutShopScope()->where('shop_id', $shopId)->sum('loyalty_discount'),
            'activeRules' => LoyaltyRule::withoutShopScope()->where('shop_id', $shopId)->where('active', true)->count(),
            'botConfigured' => $telegram->isCustomerBotConfigured($shop),
            'topCustomers' => $topCustomers,
            'recentVisits' => $recentVisits,
            'recentRewards' => $recentRewards,
            'topCustomersPage' => [
                'data' => $topCustomers,
                'current_page' => $topCustomersPaginator->currentPage(),
                'last_page' => $topCustomersPaginator->lastPage(),
                'total' => $topCustomersPaginator->total(),
                'from' => $topCustomersPaginator->firstItem() ?? 0,
                'to' => $topCustomersPaginator->lastItem() ?? 0,
            ],
            'recentVisitsPage' => [
                'data' => $recentVisits,
                'current_page' => $recentVisitsPaginator->currentPage(),
                'last_page' => $recentVisitsPaginator->lastPage(),
                'total' => $recentVisitsPaginator->total(),
                'from' => $recentVisitsPaginator->firstItem() ?? 0,
                'to' => $recentVisitsPaginator->lastItem() ?? 0,
            ],
            'recentRewardsPage' => [
                'data' => $recentRewards,
                'current_page' => $recentRewardsPaginator->currentPage(),
                'last_page' => $recentRewardsPaginator->lastPage(),
                'total' => $recentRewardsPaginator->total(),
                'from' => $recentRewardsPaginator->firstItem() ?? 0,
                'to' => $recentRewardsPaginator->lastItem() ?? 0,
            ],
        ]);
    }
}
