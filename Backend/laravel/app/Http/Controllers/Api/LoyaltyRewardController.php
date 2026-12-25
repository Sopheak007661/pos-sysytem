<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LoyaltyReward;
use App\Services\ActivityLogger;
use App\Services\LoyaltyService;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LoyaltyRewardController extends Controller
{
    public function send(Request $request, LoyaltyReward $reward, LoyaltyService $loyalty, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $result = $loyalty->notifyReward($reward);

        return response()->json([
            'sent' => $result['sent'],
            'error' => $result['error'],
            'reward' => $presenter->reward($reward->refresh()->load('rewardProduct')),
        ]);
    }

    public function void(Request $request, LoyaltyReward $reward, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        abort_unless($reward->status === LoyaltyReward::STATUS_AVAILABLE, 422, 'Only an unused reward can be cancelled.');
        $reward->update(['status' => LoyaltyReward::STATUS_VOID]);
        ActivityLogger::record('void_reward', $request->user(), 'loyalty_reward', $reward->id, [
            'cardId' => $reward->loyalty_card_id,
            'title' => $reward->title,
        ], $request);

        return response()->json($presenter->reward($reward->refresh()->load('rewardProduct')));
    }

    private function managerOnly(Request $request): void
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Only a manager can manage save points rewards.');
    }
}
