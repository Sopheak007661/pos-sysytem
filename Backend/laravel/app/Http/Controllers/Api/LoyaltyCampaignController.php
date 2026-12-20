<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyRule;
use App\Models\Product;
use App\Services\LoyaltyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LoyaltyCampaignController extends Controller
{
    private const MAX_RECIPIENTS = 200;

    public function send(Request $request, LoyaltyService $loyalty): JsonResponse
    {
        abort_unless($request->user()?->role === 'admin', 403, 'Only a manager can send special offers.');

        $data = $request->validate([
            'cardIds' => ['required_without:allWithPoints', 'array', 'max:'.self::MAX_RECIPIENTS],
            'cardIds.*' => ['integer', 'distinct', 'exists:loyalty_cards,id'],
            'allWithPoints' => ['sometimes', 'boolean'],
            'message' => ['required', 'string', 'max:600'],
            'rewardType' => ['nullable', Rule::in([LoyaltyRule::REWARD_PERCENT, LoyaltyRule::REWARD_FREE_PRODUCT])],
            'rewardPercent' => ['nullable', 'required_if:rewardType,'.LoyaltyRule::REWARD_PERCENT, 'numeric', 'gt:0', 'lte:100'],
            'rewardProductId' => ['nullable', 'required_if:rewardType,'.LoyaltyRule::REWARD_FREE_PRODUCT, 'string', 'exists:products,id'],
        ]);

        $baseQuery = LoyaltyCard::query()->when(
            (bool) ($data['allWithPoints'] ?? false),
            fn ($query) => $query->where('total_visits', '>', 0),
            fn ($query) => $query->whereIn('id', $data['cardIds'] ?? []),
        );
        $matched = (clone $baseQuery)->count();
        $cards = (clone $baseQuery)
            ->orderByDesc('total_spent')
            ->orderByDesc('id')
            ->limit(self::MAX_RECIPIENTS)
            ->get();
        if ($cards->isEmpty()) {
            return response()->json(['message' => 'No customers with save points were found.'], 422);
        }

        $rewardDefinition = $this->rewardDefinition($data, $loyalty);
        $sent = 0;
        $failed = 0;
        $rewardsIssued = 0;
        $firstError = null;
        foreach ($cards as $index => $card) {
            if ($index > 0) {
                usleep(35_000);
            }
            $result = $loyalty->sendSpecialOffer($card, $data['message'], $rewardDefinition);
            if ($result['reward']) {
                $rewardsIssued++;
            }
            if ($result['sent']) {
                $sent++;
            } else {
                $failed++;
                $firstError ??= $result['error'];
            }
        }

        return response()->json([
            'matched' => $matched,
            'selected' => $cards->count(),
            'sent' => $sent,
            'failed' => $failed,
            'rewardsIssued' => $rewardsIssued,
            'truncated' => $matched > $cards->count(),
            'firstError' => $firstError,
        ]);
    }

    /** @return array{loyalty_rule_id?: null, title: string, type: string, percent?: ?float, reward_product_id?: ?string} */
    private function rewardDefinition(array $data, LoyaltyService $loyalty): ?array
    {
        $type = $data['rewardType'] ?? null;
        if (! $type) {
            return null;
        }

        $productName = null;
        if ($type === LoyaltyRule::REWARD_FREE_PRODUCT) {
            $productName = Product::query()->whereKey($data['rewardProductId'])->value('name');
        }
        $percent = isset($data['rewardPercent']) ? (float) $data['rewardPercent'] : null;

        return [
            'title' => $loyalty->rewardTitle($type, $percent, $productName),
            'type' => $type,
            'percent' => $type === LoyaltyRule::REWARD_PERCENT ? round((float) $percent, 2) : null,
            'reward_product_id' => $type === LoyaltyRule::REWARD_FREE_PRODUCT ? $data['rewardProductId'] : null,
        ];
    }
}
