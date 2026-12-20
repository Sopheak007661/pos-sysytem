<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Support\LoyaltyPresenter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LoyaltyCardController extends Controller
{
    public function index(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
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
        $activeRules = $presenter->activeRules();
        $cards = LoyaltyCard::query()
            ->with(['rewards' => fn ($query) => $query->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
            ->withMax('visits', 'visited_at')
            ->when((bool) ($filters['has_points'] ?? false), fn ($query) => $query->where('total_visits', '>', 0))
            ->when((bool) ($filters['has_reward'] ?? false), fn ($query) => $query->whereHas('rewards', fn ($rewards) => $rewards
                ->where('status', LoyaltyReward::STATUS_AVAILABLE)
                ->where(fn ($sub) => $sub
                    ->where('source', '!=', LoyaltyReward::SOURCE_RULE)
                    ->orWhereHas('rule', fn ($rule) => $rule->where('active', true)))))
            ->when((bool) ($filters['telegram_linked'] ?? false), fn ($query) => $query->whereNotNull('telegram_chat_id')->where('telegram_chat_id', '!=', ''))
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%")
                    ->orWhere('code', 'like', "%{$search}%");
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
        $data = $this->validatedCard($request);
        $card = LoyaltyCard::query()->create([
            ...$data,
            'created_by' => $request->user()->id,
        ]);

        return response()->json($presenter->card($card), 201);
    }

    public function find(Request $request, LoyaltyPresenter $presenter): JsonResponse
    {
        if (LoyaltyRule::query()->where('active', true)->doesntExist()) {
            return response()->json(['message' => 'This save points card is expired.'], 422);
        }

        $data = $request->validate(['code' => ['required', 'string', 'max:80']]);
        $raw = trim($data['code']);
        $card = LoyaltyCard::query()
            ->with(['rewards' => fn ($query) => $query->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
            ->where('code', LoyaltyCard::normalizeCode($raw))
            ->first();
        if (! $card) {
            $phone = preg_replace('/[\s()-]+/', '', $raw) ?? $raw;
            $card = LoyaltyCard::query()
                ->with(['rewards' => fn ($query) => $query->where('status', LoyaltyReward::STATUS_AVAILABLE)->with(['rewardProduct', 'rule'])])
                ->where(fn ($query) => $query->where('phone', $raw)->orWhere('phone', $phone))
                ->first();
        }
        if (! $card) {
            return response()->json(['message' => 'No save points card matches that code or phone number.'], 404);
        }

        return response()->json($presenter->card($card));
    }

    public function show(LoyaltyCard $card, LoyaltyPresenter $presenter): JsonResponse
    {
        $card->load(['rewards' => fn ($query) => $query->with(['rewardProduct', 'rule'])->orderByDesc('issued_at')->orderByDesc('id')]);
        $visits = $card->visits()->with('recordedBy:id,name')->orderByDesc('visited_at')->orderByDesc('id')->limit(50)->get();

        return response()->json([
            ...$presenter->card($card),
            'rewards' => $card->rewards->map(fn (LoyaltyReward $reward) => $presenter->reward($reward))->values(),
            'visits' => $visits->map(fn ($visit) => $presenter->visit($visit))->values(),
        ]);
    }

    public function update(Request $request, LoyaltyCard $card, LoyaltyPresenter $presenter): JsonResponse
    {
        $this->managerOnly($request);
        $card->update($this->validatedCard($request));

        return response()->json($presenter->card($card->refresh()));
    }

    public function destroy(Request $request, LoyaltyCard $card): JsonResponse
    {
        $this->managerOnly($request);
        $card->delete();

        return response()->json(['message' => 'Save points card removed.']);
    }

    /** @return array{name: string, phone: string, telegram_chat_id: ?string, note: ?string} */
    private function validatedCard(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'phone' => ['required', 'string', 'min:5', 'max:40', 'regex:/^[0-9+\-\s()]{5,40}$/'],
            'telegramChatId' => ['nullable', 'string', 'max:40', 'regex:/^(@[A-Za-z0-9_]{5,32}|-?\d{5,20})$/'],
            'note' => ['nullable', 'string', 'max:255'],
        ]);

        return [
            'name' => trim($data['name']),
            'phone' => trim($data['phone']),
            'telegram_chat_id' => filled($data['telegramChatId'] ?? null) ? trim($data['telegramChatId']) : null,
            'note' => filled($data['note'] ?? null) ? trim($data['note']) : null,
        ];
    }

    private function managerOnly(Request $request): void
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Only a manager can change or remove a save points card.');
    }
}
