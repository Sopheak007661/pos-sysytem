<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Api\Concerns\ResolvesLoyaltyShop;
use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyDispatchLog;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyTransaction;
use App\Services\LoyaltyDispatchService;
use App\Services\LoyaltyService;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class LoyaltyCardController extends Controller
{
    use ResolvesLoyaltyShop;

    public function index(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'has_points' => ['sometimes', 'boolean'],
            'has_reward' => ['sometimes', 'boolean'],
            'telegram_linked' => ['sometimes', 'boolean'],
            'sort' => ['nullable', Rule::in(['recent', 'most_spent', 'most_visits', 'name'])],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $search = trim((string) ($filters['search'] ?? ''));
        $sort = $filters['sort'] ?? 'recent';
        $activeRules = $presenter->activeRules($shopId);
        $cards = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with(['rewards' => fn ($query) => $query->where('shop_id', $shopId)->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
            ->withMax('visits', 'visited_at')
            ->when((bool) ($filters['has_points'] ?? false), fn ($query) => $query->where('total_visits', '>', 0))
            ->when((bool) ($filters['has_reward'] ?? false), fn ($query) => $query->whereHas('rewards', fn ($rewards) => $rewards
                ->where('shop_id', $shopId)
                ->where('status', LoyaltyReward::STATUS_AVAILABLE)
                ->where(fn ($sub) => $sub
                    ->where('source', '!=', LoyaltyReward::SOURCE_RULE)
                    ->orWhereHas('rule', fn ($rule) => $rule->where('active', true)))))
            ->when((bool) ($filters['telegram_linked'] ?? false), fn ($query) => $query->whereNotNull('telegram_chat_id')->where('telegram_chat_id', '!=', ''))
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%")
                    ->orWhere('code', 'like', "%{$search}%")
                    ->orWhere('member_code', 'like', "%{$search}%");
            }))
            ->when($sort === 'most_spent', fn ($query) => $query->orderByDesc('total_spent')->orderByDesc('total_visits'))
            ->when($sort === 'most_visits', fn ($query) => $query->orderByDesc('total_visits')->orderByDesc('total_spent'))
            ->when($sort === 'name', fn ($query) => $query->orderBy('name'))
            ->when($sort === 'recent', fn ($query) => $query->orderByDesc('updated_at'))
            ->orderByDesc('id')
            ->paginate(10);

        return response()->json($cards->through(fn (LoyaltyCard $card) => $presenter->card($card, $activeRules)));
    }

    public function store(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $this->rejectManualTelegramId($request);

        $data = $this->validatedCard($request, $shopId);
        $card = LoyaltyCard::withoutShopScope()->create([
            ...$data,
            'shop_id' => $shopId,
            'card_issued_at' => now(),
            'created_by' => $request->user()->id,
        ]);

        return response()->json($presenter->card($card, $presenter->activeRules($shopId)), 201);
    }

    public function find(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        if (LoyaltyRule::withoutShopScope()->where('shop_id', $shopId)->where('active', true)->doesntExist()) {
            return response()->json(['message' => 'This save points card is expired.'], 422);
        }

        $data = $request->validate(['code' => ['required', 'string', 'max:120']]);
        $card = $this->findScopedCardByIdentifier($shopId, $data['code']);
        if (! $card) {
            return response()->json(['message' => 'No save points card matches that code or phone number.'], 404);
        }

        return response()->json($presenter->card($card, $presenter->activeRules($shopId)));
    }

    public function verify(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $data = $request->validate([
            'code' => ['nullable', 'string', 'max:120'],
            'token' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
        ]);

        $identifier = trim((string) ($data['token'] ?? $data['code'] ?? $data['phone'] ?? ''));
        if ($identifier === '') {
            throw ValidationException::withMessages(['code' => ['Provide a member code, card QR token, or phone number.']]);
        }

        $card = $this->findScopedCardByIdentifier($shopId, $identifier);
        if (! $card) {
            return response()->json(['message' => 'No loyalty card belongs to this shop for the provided code.'], 404);
        }

        $activeRules = $presenter->activeRules($shopId);

        return response()->json([
            'verified' => true,
            'shopId' => $shopId,
            'card' => $presenter->card($card, $activeRules),
        ]);
    }

    public function show(Request $request, int $cardId, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = $this->findScopedCardOrFail($shopId, $cardId);
        $card->load(['rewards' => fn ($query) => $query->where('shop_id', $shopId)->with(['rewardProduct', 'rule'])->orderByDesc('issued_at')->orderByDesc('id')]);
        $visits = $card->visits()->where('shop_id', $shopId)->with('recordedBy:id,name')->orderByDesc('visited_at')->orderByDesc('id')->limit(50)->get();
        $transactions = LoyaltyTransaction::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('loyalty_card_id', $card->id)
            ->with('recordedBy:id,name')
            ->orderByDesc('id')
            ->limit(50)
            ->get();
        $dispatchLogs = LoyaltyDispatchLog::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('loyalty_card_id', $card->id)
            ->with('dispatchedBy:id,name')
            ->orderByDesc('id')
            ->limit(30)
            ->get();

        return response()->json([
            ...$presenter->card($card, $presenter->activeRules($shopId)),
            'rewards' => $card->rewards->map(fn (LoyaltyReward $reward) => $presenter->reward($reward))->values(),
            'visits' => $visits->map(fn ($visit) => $presenter->visit($visit))->values(),
            'transactions' => $transactions->map(fn (LoyaltyTransaction $tx) => $presenter->transaction($tx))->values(),
            'dispatchLogs' => $dispatchLogs->map(fn (LoyaltyDispatchLog $log) => $presenter->dispatchLog($log))->values(),
        ]);
    }

    public function update(Request $request, int $cardId, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $this->rejectManualTelegramId($request);

        $card = $this->findScopedCardOrFail($shopId, $cardId);
        $card->update($this->validatedCard($request, $shopId, $card->id));

        return response()->json($presenter->card($card->refresh(), $presenter->activeRules($shopId)));
    }

    public function destroy(Request $request, int $cardId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = $this->findScopedCardOrFail($shopId, $cardId);
        $card->delete();

        return response()->json(['message' => 'Save points card removed.']);
    }

    public function dispatchCard(
        Request $request,
        int $cardId,
        LoyaltyDispatchService $dispatch,
        LoyaltyPresenter $presenter,
    ): JsonResponse {
        $shop = $this->resolveLoyaltyShop($request);
        $card = $this->findScopedCardOrFail((int) $shop->id, $cardId);

        $data = $request->validate([
            'channel' => ['required', Rule::in([LoyaltyDispatchLog::CHANNEL_TELEGRAM, LoyaltyDispatchLog::CHANNEL_PRINT])],
            'isRepeatOrder' => ['sometimes', 'boolean'],
            'idempotencyKey' => ['nullable', 'string', 'max:100', 'regex:/^[A-Za-z0-9:_-]+$/'],
        ]);

        $result = $dispatch->dispatchCardQr(
            $shop,
            $card,
            $data['channel'],
            $request->user(),
            (bool) ($data['isRepeatOrder'] ?? false),
            $data['idempotencyKey'] ?? null,
        );

        return response()->json([
            'allowed' => $result['allowed'],
            'status' => $result['status'],
            'message' => $result['message'],
            'card' => $presenter->card($result['card'], $presenter->activeRules((int) $shop->id)),
            'dispatchLog' => $presenter->dispatchLog($result['log']),
        ], $result['httpCode']);
    }

    public function dispatchReceipt(
        Request $request,
        int $cardId,
        LoyaltyDispatchService $dispatch,
        LoyaltyPresenter $presenter,
    ): JsonResponse {
        $shop = $this->resolveLoyaltyShop($request);
        $card = $this->findScopedCardOrFail((int) $shop->id, $cardId);

        $data = $request->validate([
            'orderId' => ['required', 'string', 'max:80'],
            'channel' => ['required', Rule::in([LoyaltyDispatchLog::CHANNEL_TELEGRAM, LoyaltyDispatchLog::CHANNEL_PRINT])],
            'idempotencyKey' => ['nullable', 'string', 'max:100', 'regex:/^[A-Za-z0-9:_-]+$/'],
        ]);

        $order = CafeOrder::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereKey($data['orderId'])
            ->firstOrFail();

        $result = $dispatch->dispatchReceipt(
            $shop,
            $card,
            $order,
            $data['channel'],
            $request->user(),
            $data['idempotencyKey'] ?? null,
        );

        return response()->json([
            'allowed' => $result['allowed'],
            'status' => $result['status'],
            'message' => $result['message'],
            'receiptStartParam' => $result['receiptStartParam'],
            'dispatchLog' => $presenter->dispatchLog($result['log']),
        ], $result['httpCode']);
    }

    public function redeem(
        Request $request,
        int $cardId,
        LoyaltyService $loyalty,
        LoyaltyPresenter $presenter,
    ): JsonResponse {
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = $this->findScopedCardOrFail($shopId, $cardId);

        $data = $request->validate([
            'points' => ['required', 'integer', 'min:1', 'max:100000'],
            'note' => ['nullable', 'string', 'max:255'],
            'orderId' => ['nullable', 'string', 'max:80'],
            'clientRequestId' => ['nullable', 'string', 'max:80', 'regex:/^[A-Za-z0-9_-]+$/'],
        ]);

        $result = $loyalty->redeemPoints(
            $card,
            (int) $data['points'],
            $request->user(),
            filled($data['note'] ?? null) ? trim($data['note']) : null,
            $data['clientRequestId'] ?? null,
            $data['orderId'] ?? null,
        );

        return response()->json([
            'card' => $presenter->card($result['card'], $presenter->activeRules($shopId)),
            'transaction' => $presenter->transaction($result['transaction']),
            'duplicate' => (bool) $result['duplicate'],
        ], $result['duplicate'] ? 200 : 201);
    }

    public function transactions(Request $request, int $cardId, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = $this->findScopedCardOrFail($shopId, $cardId);

        $transactions = LoyaltyTransaction::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('loyalty_card_id', $card->id)
            ->with('recordedBy:id,name')
            ->orderByDesc('id')
            ->paginate(20);

        return response()->json($transactions->through(fn (LoyaltyTransaction $tx) => $presenter->transaction($tx)));
    }

    public function dispatchLogs(Request $request, int $cardId, LoyaltyPresenter $presenter): JsonResponse
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $card = $this->findScopedCardOrFail($shopId, $cardId);

        $logs = LoyaltyDispatchLog::withoutShopScope()
            ->where('shop_id', $shopId)
            ->where('loyalty_card_id', $card->id)
            ->with('dispatchedBy:id,name')
            ->orderByDesc('id')
            ->paginate(20);

        return response()->json($logs->through(fn (LoyaltyDispatchLog $log) => $presenter->dispatchLog($log)));
    }

    private function findScopedCardOrFail(int $shopId, int $cardId): LoyaltyCard
    {
        return LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->whereKey($cardId)
            ->firstOrFail();
    }

    private function findScopedCardByIdentifier(int $shopId, string $identifier): ?LoyaltyCard
    {
        $raw = trim($identifier);
        $qrToken = LoyaltyCard::extractRawQrToken($raw);
        $normalizedCode = LoyaltyCard::normalizeCode($raw);

        $card = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with(['rewards' => fn ($query) => $query->where('shop_id', $shopId)->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
            ->where(function ($query) use ($qrToken, $normalizedCode): void {
                $query->where('card_qr_token', $qrToken)
                    ->orWhere('member_code', $normalizedCode)
                    ->orWhere('code', $normalizedCode);
            })
            ->first();

        if ($card) {
            return $card;
        }

        $phone = preg_replace('/[\s()-]+/', '', $raw) ?? $raw;

        return LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shopId)
            ->with(['rewards' => fn ($query) => $query->where('shop_id', $shopId)->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
            ->where(fn ($query) => $query->where('phone', $raw)->orWhere('phone', $phone))
            ->first();
    }

    private function rejectManualTelegramId(Request $request): void
    {
        if (filled($request->input('telegramChatId')) || filled($request->input('telegram_chat_id'))) {
            throw ValidationException::withMessages([
                'telegramChatId' => ['Telegram chat ID cannot be entered manually. Use the verified Telegram bind link or Mini App binding.'],
            ]);
        }
    }

    /** @return array{name: string, phone: string, note: ?string} */
    private function validatedCard(Request $request, int $shopId, ?int $ignoreCardId = null): array
    {
        $rawName = $request->input('name', $request->input('customer_name'));
        $request->merge(['name' => is_string($rawName) ? trim($rawName) : $rawName]);

        $phoneUnique = Rule::unique('loyalty_cards', 'phone')
            ->where(fn ($query) => $query->where('shop_id', $shopId));
        if ($ignoreCardId !== null) {
            $phoneUnique->ignore($ignoreCardId);
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'phone' => ['required', 'string', 'min:5', 'max:40', 'regex:/^[0-9+\-\s()]{5,40}$/', $phoneUnique],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        return [
            'name' => trim($data['name']),
            'phone' => trim($data['phone']),
            'note' => filled($data['note'] ?? null) ? trim($data['note']) : null,
        ];
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can change or remove a save points card.');
    }
}
