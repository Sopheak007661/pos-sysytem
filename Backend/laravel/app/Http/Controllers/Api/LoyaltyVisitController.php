<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Services\LoyaltyService;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LoyaltyVisitController extends Controller
{
    public function store(Request $request, LoyaltyCard $card, LoyaltyService $loyalty, LoyaltyPresenter $presenter): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0', 'max:9999999.99'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        $result = $loyalty->recordVisit(
            $card,
            (float) $data['amount'],
            $request->user(),
            null,
            filled($data['note'] ?? null) ? trim($data['note']) : null,
        );
        $loyalty->notifyRewards($result['rewards']);

        return response()->json([
            'card' => $presenter->card($card->refresh()),
            'visit' => $presenter->visit($result['visit']),
            'rewards' => $result['rewards']
                ->map(fn (LoyaltyReward $reward) => $presenter->reward($reward->fresh('rewardProduct')))
                ->values(),
        ], 201);
    }
}
