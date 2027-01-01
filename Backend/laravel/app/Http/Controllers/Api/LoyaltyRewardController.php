<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\LoyaltyReward;
use App\Services\ActivityLogger;
use App\Services\LoyaltyService;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LoyaltyRewardController extends Controller
{
    use ResolvesLoyaltyShop;

    public function send(Request $request, int $rewardId, LoyaltyService $loyalty, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $reward = LoyaltyReward::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($rewardId)
            ->firstOrFail();

        $result = $loyalty->notifyReward($reward);

        return response()->json([
            'sent' => $result['sent'],
            'error' => $result['error'],
            'reward' => $presenter->reward($reward->refresh()->load('rewardProduct')),
        ]);
    }

    public function void(Request $request, int $rewardId, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $reward = LoyaltyReward::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($rewardId)
            ->firstOrFail();

        abort_unless($reward->status === LoyaltyReward::STATUS_AVAILABLE, 422, 'Only an unused reward can be cancelled.');
        $reward->update(['status' => LoyaltyReward::STATUS_VOID]);
        ActivityLogger::record('void_reward', $request->user(), 'loyalty_reward', $reward->id, [
            'cardId' => $reward->loyalty_card_id,
            'title' => $reward->title,
        ], $request, $shopId);

        return response()->json($presenter->reward($reward->refresh()->load('rewardProduct')));
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can manage save points rewards.');
    }
}
