<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyVisit;
use App\Services\LoyaltyService;
use App\Support\LoyaltyPresenter;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LoyaltyVisitController extends Controller
{
    use ResolvesLoyaltyShop;

    public function store(Request $request, int $cardId, LoyaltyService $loyalty, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($cardId)
            ->firstOrFail();

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0', 'max:9999999.99'],
            'note' => ['nullable', 'string', 'max:255'],
            'clientRequestId' => ['nullable', 'string', 'max:80', 'regex:/^[A-Za-z0-9_-]+$/'],
        ]);

        $clientRequestId = filled($data['clientRequestId'] ?? null) ? trim($data['clientRequestId']) : null;

        try {
            $result = $loyalty->recordVisit(
                $card,
                (float) $data['amount'],
                $request->user(),
                null,
                filled($data['note'] ?? null) ? trim($data['note']) : null,
                false,
                $clientRequestId,
            );
        } catch (QueryException $error) {
            if ($clientRequestId === null || ! $this->isDuplicateKeyError($error)) {
                throw $error;
            }
            $existing = LoyaltyVisit::withoutShopScope()
                ->where('shop_id', $shopId)
                ->where('client_request_id', $clientRequestId)
                ->firstOrFail();
            abort_unless((int) $existing->loyalty_card_id === (int) $card->id, 409, 'This visit request was already used.');

            return response()->json([
                'card' => $presenter->card($card->refresh(), $presenter->activeRules($shopId)),
                'visit' => $presenter->visit($existing),
                'rewards' => [],
                'duplicate' => true,
            ], 200);
        }

        if (! ($result['duplicate'] ?? false)) {
            $loyalty->notifyRewards($result['rewards']);
        }

        return response()->json([
            'card' => $presenter->card($card->refresh(), $presenter->activeRules($shopId)),
            'visit' => $presenter->visit($result['visit']),
            'transaction' => $result['transaction'] ? $presenter->transaction($result['transaction']) : null,
            'rewards' => $result['rewards']
                ->map(fn (LoyaltyReward $reward) => $presenter->reward($reward->fresh('rewardProduct')))
                ->values(),
            'duplicate' => (bool) ($result['duplicate'] ?? false),
        ], ($result['duplicate'] ?? false) ? 200 : 201);
    }

    private function isDuplicateKeyError(QueryException $error): bool
    {
        $sqlState = (string) ($error->errorInfo[0] ?? '');
        $driverCode = (int) ($error->errorInfo[1] ?? 0);

        return $sqlState === '23000' || $sqlState === '23505' || $driverCode === 1062;
    }
}
