<?php

namespace App\Http\Controllers\Api;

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
    public function summary(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Only a manager can view save points analytics.');

        [$todayStart, $tomorrowStart] = app(CafeTime::class)->utcBoundsForDate();
        $todayVisits = LoyaltyVisit::query()
            ->where('visited_at', '>=', $todayStart)
            ->where('visited_at', '<', $tomorrowStart);

        $customersPage = max(1, $request->integer('customersPage', 1));
        $visitsPage = max(1, $request->integer('visitsPage', 1));
        $rewardsPage = max(1, $request->integer('rewardsPage', 1));

        $topCustomersPaginator = LoyaltyCard::query()
            ->orderByDesc('total_spent')
            ->orderByDesc('total_visits')
            ->paginate(10, ['*'], 'customersPage', $customersPage);

        $recentVisitsPaginator = LoyaltyVisit::query()
            ->with('card:id,name,code')
            ->orderByDesc('visited_at')
            ->orderByDesc('id')
            ->paginate(10, ['*'], 'visitsPage', $visitsPage);

        $recentRewardsPaginator = LoyaltyReward::query()
            ->with('card:id,name,code')
            ->orderByDesc('issued_at')
            ->orderByDesc('id')
            ->paginate(10, ['*'], 'rewardsPage', $rewardsPage);

        $topCustomers = collect($topCustomersPaginator->items())
            ->map(fn (LoyaltyCard $card): array => [
                'id' => $card->id,
                'code' => $card->code,
                'name' => $card->name,
                'phone' => $card->phone,
                'totalVisits' => $card->total_visits,
                'totalSpent' => (float) $card->total_spent,
            ])
            ->values();

        $recentVisits = collect($recentVisitsPaginator->items())
            ->map(fn (LoyaltyVisit $visit): array => [
                'id' => $visit->id,
                'cardId' => $visit->loyalty_card_id,
                'customerName' => $visit->card?->name,
                'cardCode' => $visit->card?->code,
                'amount' => (float) $visit->amount,
                'visitedAt' => $visit->visited_at?->toISOString(),
            ])
            ->values();

        $recentRewards = collect($recentRewardsPaginator->items())
            ->map(fn (LoyaltyReward $reward): array => [
                'id' => $reward->id,
                'customerName' => $reward->card?->name,
                'cardCode' => $reward->card?->code,
                'title' => $reward->title,
                'status' => $reward->status,
                'source' => $reward->source,
                'issuedAt' => $reward->issued_at?->toISOString(),
            ])
            ->values();

        return response()->json([
            'customerCount' => LoyaltyCard::query()->count(),
            'customersWithVisits' => LoyaltyCard::query()->where('total_visits', '>', 0)->count(),
            'totalVisits' => (int) LoyaltyCard::query()->sum('total_visits'),
            'visitsToday' => (clone $todayVisits)->count(),
            'spendToday' => (float) (clone $todayVisits)->sum('amount'),
            'totalSpent' => (float) LoyaltyCard::query()->sum('total_spent'),
            'rewardsAvailable' => LoyaltyReward::query()->where('status', LoyaltyReward::STATUS_AVAILABLE)->count(),
            'rewardsUsed' => LoyaltyReward::query()->where('status', LoyaltyReward::STATUS_USED)->count(),
            'rewardDiscountTotal' => (float) CafeOrder::query()->sum('loyalty_discount'),
            'activeRules' => LoyaltyRule::query()->where('active', true)->count(),
            'botConfigured' => $telegram->isConfigured(),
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
