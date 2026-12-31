<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\FinancialTransaction;
use App\Models\Shop;
use App\Services\ActivityLogger;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\Rule;

class FinancialTransactionController extends Controller
{
    private const ALLOWED_PER_PAGE = [20, 50, 100];

    private const DEFAULT_PER_PAGE = 20;

    public function index(Request $request): JsonResponse
    {
        $shop = $this->requireShop($request);
        $exchangeRate = $this->resolveExchangeRate($shop);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'type' => ['nullable', Rule::in(['all', FinancialTransaction::TYPE_INCOME, FinancialTransaction::TYPE_SPENDING])],
            'category' => ['nullable', 'string', 'max:80'],
            'from_date' => ['nullable', 'date_format:Y-m-d'],
            'to_date' => ['nullable', 'date_format:Y-m-d'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
            'page' => ['nullable', 'integer', 'min:1'],
            'include_pos_sales' => ['nullable', 'boolean'],
        ]);

        $search = trim((string) ($validated['search'] ?? ''));
        $type = strtolower(trim((string) ($validated['type'] ?? 'all')));
        $category = trim((string) ($validated['category'] ?? ''));
        $fromDate = $validated['from_date'] ?? null;
        $toDate = $validated['to_date'] ?? null;
        $includePosSales = $request->has('include_pos_sales')
            ? filter_var($request->query('include_pos_sales'), FILTER_VALIDATE_BOOLEAN)
            : true;

        if ($fromDate && $toDate && $fromDate > $toDate) {
            [$fromDate, $toDate] = [$toDate, $fromDate];
        }

        $requestedPerPage = (int) ($validated['per_page'] ?? self::DEFAULT_PER_PAGE);
        $perPage = self::DEFAULT_PER_PAGE;
        foreach (self::ALLOWED_PER_PAGE as $option) {
            if ($requestedPerPage === $option) {
                $perPage = $option;
                break;
            }
        }

        $baseQuery = FinancialTransaction::query()
            ->where('shop_id', $shop->id);

        if ($fromDate !== null) {
            $baseQuery->whereDate('transaction_date', '>=', $fromDate);
        }
        if ($toDate !== null) {
            $baseQuery->whereDate('transaction_date', '<=', $toDate);
        }
        if ($type !== '' && $type !== 'all') {
            $baseQuery->where('type', $type);
        }
        if ($category !== '' && strtolower($category) !== 'all') {
            $baseQuery->where('category', $category);
        }
        if ($search !== '') {
            $like = '%'.mb_strtolower($search).'%';
            $baseQuery->where(function ($query) use ($like): void {
                $query->whereRaw('LOWER(title) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(category) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(COALESCE(notes, \'\')) LIKE ?', [$like]);
            });
        }

        // Compute KPI totals across the entire filtered dataset (not just the current page).
        $allFiltered = (clone $baseQuery)
            ->orderBy('transaction_date')
            ->get(['type', 'category', 'amount', 'currency', 'amount_usd', 'transaction_date']);

        $manualIncomeUsd = 0.0;
        $totalSpendingUsd = 0.0;
        $incomeUsdRaw = 0.0;
        $incomeKhrRaw = 0.0;
        $spendingUsdRaw = 0.0;
        $spendingKhrRaw = 0.0;
        $dailyMap = [];
        $spendingCategoryMap = [];
        $timezone = config('app.cafe_timezone', 'Asia/Bangkok');
        $todayKey = now($timezone)->toDateString();
        $todaySpendingUsd = 0.0;

        foreach ($allFiltered as $row) {
            $rowDate = $row->transaction_date?->format('Y-m-d') ?? (string) $row->getRawOriginal('transaction_date');
            $usd = round((float) $row->amount_usd, 2);
            $rawAmount = (float) $row->amount;
            $isUsd = strtoupper((string) $row->currency) !== FinancialTransaction::CURRENCY_KHR;

            if (! isset($dailyMap[$rowDate])) {
                $dailyMap[$rowDate] = [
                    'date' => $rowDate,
                    'incomeUsd' => 0.0,
                    'manualIncomeUsd' => 0.0,
                    'posSalesUsd' => 0.0,
                    'spendingUsd' => 0.0,
                    'netProfitUsd' => 0.0,
                ];
            }

            if ($row->type === FinancialTransaction::TYPE_INCOME) {
                $manualIncomeUsd += $usd;
                $dailyMap[$rowDate]['manualIncomeUsd'] += $usd;
                $dailyMap[$rowDate]['incomeUsd'] += $usd;
                if ($isUsd) {
                    $incomeUsdRaw += $rawAmount;
                } else {
                    $incomeKhrRaw += $rawAmount;
                }
            } else {
                $totalSpendingUsd += $usd;
                $dailyMap[$rowDate]['spendingUsd'] += $usd;
                if ($rowDate === $todayKey) {
                    $todaySpendingUsd += $usd;
                }
                $catKey = trim((string) $row->category) ?: 'Other Expense';
                if (! isset($spendingCategoryMap[$catKey])) {
                    $spendingCategoryMap[$catKey] = ['category' => $catKey, 'amountUsd' => 0.0, 'count' => 0];
                }
                $spendingCategoryMap[$catKey]['amountUsd'] += $usd;
                $spendingCategoryMap[$catKey]['count']++;
                if ($isUsd) {
                    $spendingUsdRaw += $rawAmount;
                } else {
                    $spendingKhrRaw += $rawAmount;
                }
            }
        }

        usort($spendingCategoryMap, fn (array $a, array $b): int => $b['amountUsd'] <=> $a['amountUsd']);
        $spendingByCategory = array_map(fn (array $item): array => [
            'category' => $item['category'],
            'amountUsd' => round((float) $item['amountUsd'], 2),
            'count' => (int) $item['count'],
        ], array_values($spendingCategoryMap));

        // Optional read-only summary from completed POS sales (does not alter POS tables).
        $posSalesUsd = 0.0;
        $posOrderCount = 0;
        $shouldIncludePos = $includePosSales && $type !== FinancialTransaction::TYPE_SPENDING && $search === '' && ($category === '' || strtolower($category) === 'all');

        if ($shouldIncludePos && Schema::hasTable('orders')) {
            $cafeTime = app(CafeTime::class);
            $ordersQuery = CafeOrder::query()
                ->where('shop_id', $shop->id)
                ->where('status', 'Complete');

            if (Schema::hasColumn('orders', 'voided_at')) {
                $ordersQuery->whereNull('voided_at');
            }

            if ($fromDate && $toDate) {
                [$startUtc, $endUtc] = $cafeTime->utcBoundsForDateRange($fromDate, $toDate);
                $ordersQuery->where('created_at', '>=', $startUtc)->where('created_at', '<', $endUtc);
            } elseif ($fromDate) {
                [$startUtc] = $cafeTime->utcBoundsForDate($fromDate);
                $ordersQuery->where('created_at', '>=', $startUtc);
            } elseif ($toDate) {
                [, $endUtc] = $cafeTime->utcBoundsForDate($toDate);
                $ordersQuery->where('created_at', '<', $endUtc);
            }

            $orders = $ordersQuery->get(['total', 'created_at']);
            $timezone = config('app.cafe_timezone', 'Asia/Bangkok');

            foreach ($orders as $order) {
                $orderTotal = round((float) $order->total, 2);
                $posSalesUsd += $orderTotal;
                $posOrderCount++;

                $orderDate = $order->created_at?->copy()->setTimezone($timezone)->format('Y-m-d');
                if ($orderDate) {
                    if (! isset($dailyMap[$orderDate])) {
                        $dailyMap[$orderDate] = [
                            'date' => $orderDate,
                            'incomeUsd' => 0.0,
                            'manualIncomeUsd' => 0.0,
                            'posSalesUsd' => 0.0,
                            'spendingUsd' => 0.0,
                            'netProfitUsd' => 0.0,
                        ];
                    }
                    $dailyMap[$orderDate]['posSalesUsd'] += $orderTotal;
                    $dailyMap[$orderDate]['incomeUsd'] += $orderTotal;
                }
            }
        }

        ksort($dailyMap);
        $chartSeries = [];
        foreach ($dailyMap as $point) {
            $inc = round((float) $point['incomeUsd'], 2);
            $spd = round((float) $point['spendingUsd'], 2);
            $chartSeries[] = [
                'date' => $point['date'],
                'incomeUsd' => $inc,
                'manualIncomeUsd' => round((float) $point['manualIncomeUsd'], 2),
                'posSalesUsd' => round((float) $point['posSalesUsd'], 2),
                'spendingUsd' => $spd,
                'netProfitUsd' => round($inc - $spd, 2),
            ];
        }

        $totalIncomeUsd = round($manualIncomeUsd + $posSalesUsd, 2);
        $totalSpendingUsd = round($totalSpendingUsd, 2);
        $netProfitUsd = round($totalIncomeUsd - $totalSpendingUsd, 2);

        $categories = FinancialTransaction::query()
            ->where('shop_id', $shop->id)
            ->select('category')
            ->distinct()
            ->orderBy('category')
            ->pluck('category')
            ->values();

        $paginated = (clone $baseQuery)
            ->with('creator:id,name')
            ->orderByDesc('transaction_date')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json([
            'data' => collect($paginated->items())
                ->map(fn (FinancialTransaction $tx): array => $tx->toApiArray())
                ->values(),
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
                'from' => $paginated->firstItem() ?? 0,
                'to' => $paginated->lastItem() ?? 0,
            ],
            'summary' => [
                'totalIncomeUsd' => $totalIncomeUsd,
                'totalSpendingUsd' => $totalSpendingUsd,
                'todaySpendingUsd' => round($todaySpendingUsd, 2),
                'netProfitUsd' => $netProfitUsd,
                'totalIncomeKhr' => (int) round($totalIncomeUsd * $exchangeRate),
                'totalSpendingKhr' => (int) round($totalSpendingUsd * $exchangeRate),
                'netProfitKhr' => (int) round($netProfitUsd * $exchangeRate),
                'manualIncomeUsd' => round($manualIncomeUsd, 2),
                'posSalesUsd' => round($posSalesUsd, 2),
                'posOrderCount' => $posOrderCount,
                'posIncluded' => $shouldIncludePos,
                'transactionCount' => $allFiltered->count(),
                'exchangeRate' => $exchangeRate,
                'shopName' => $shop->name,
                'rawByCurrency' => [
                    'incomeUsd' => round($incomeUsdRaw, 2),
                    'incomeKhr' => (int) round($incomeKhrRaw),
                    'spendingUsd' => round($spendingUsdRaw, 2),
                    'spendingKhr' => (int) round($spendingKhrRaw),
                ],
            ],
            'chartSeries' => $chartSeries,
            'spendingByCategory' => $spendingByCategory,
            'categories' => $categories,
            'filters' => [
                'search' => $search,
                'type' => $type,
                'category' => $category,
                'from_date' => $fromDate,
                'to_date' => $toDate,
                'per_page' => $perPage,
                'include_pos_sales' => $includePosSales,
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $shop = $this->requireShop($request);
        $exchangeRate = $this->resolveExchangeRate($shop);

        $data = $request->validate([
            'type' => ['required', Rule::in([FinancialTransaction::TYPE_INCOME, FinancialTransaction::TYPE_SPENDING])],
            'category' => ['required', 'string', 'max:80'],
            'title' => ['required', 'string', 'max:160'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999999'],
            'currency' => ['required', Rule::in([FinancialTransaction::CURRENCY_USD, FinancialTransaction::CURRENCY_KHR])],
            'transaction_date' => ['required', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $amount = round((float) $data['amount'], 2);
        $currency = strtoupper((string) $data['currency']);
        $amountUsd = $this->convertToUsd($amount, $currency, $exchangeRate);

        $tx = FinancialTransaction::query()->create([
            'shop_id' => $shop->id,
            'type' => (string) $data['type'],
            'category' => trim((string) $data['category']),
            'title' => trim((string) $data['title']),
            'amount' => $amount,
            'currency' => $currency,
            'amount_usd' => $amountUsd,
            'exchange_rate_snapshot' => $exchangeRate,
            'transaction_date' => $data['transaction_date'],
            'notes' => filled($data['notes'] ?? null) ? trim((string) $data['notes']) : null,
            'created_by' => $request->user()?->id,
        ]);

        $tx->load('creator:id,name');

        ActivityLogger::record('financial_transaction_created', $request->user(), 'financial_transaction', $tx->id, [
            'type' => $tx->type,
            'category' => $tx->category,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
            'transactionDate' => $data['transaction_date'],
        ], $request, (int) $shop->id);

        return response()->json([
            'data' => $tx->toApiArray(),
        ], 201);
    }

    public function show(Request $request, int $transactionId): JsonResponse
    {
        $shop = $this->requireShop($request);
        $tx = FinancialTransaction::query()
            ->where('shop_id', $shop->id)
            ->with('creator:id,name')
            ->findOrFail($transactionId);

        return response()->json([
            'data' => $tx->toApiArray(),
        ]);
    }

    public function update(Request $request, int $transactionId): JsonResponse
    {
        $shop = $this->requireShop($request);
        $tx = FinancialTransaction::query()
            ->where('shop_id', $shop->id)
            ->findOrFail($transactionId);

        $data = $request->validate([
            'type' => ['sometimes', 'required', Rule::in([FinancialTransaction::TYPE_INCOME, FinancialTransaction::TYPE_SPENDING])],
            'category' => ['sometimes', 'required', 'string', 'max:80'],
            'title' => ['sometimes', 'required', 'string', 'max:160'],
            'amount' => ['sometimes', 'required', 'numeric', 'gt:0', 'max:999999999999'],
            'currency' => ['sometimes', 'required', Rule::in([FinancialTransaction::CURRENCY_USD, FinancialTransaction::CURRENCY_KHR])],
            'transaction_date' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $updates = [];
        if (array_key_exists('type', $data)) {
            $updates['type'] = (string) $data['type'];
        }
        if (array_key_exists('category', $data)) {
            $updates['category'] = trim((string) $data['category']);
        }
        if (array_key_exists('title', $data)) {
            $updates['title'] = trim((string) $data['title']);
        }
        if (array_key_exists('transaction_date', $data)) {
            $updates['transaction_date'] = $data['transaction_date'];
        }
        if (array_key_exists('notes', $data)) {
            $updates['notes'] = filled($data['notes']) ? trim((string) $data['notes']) : null;
        }

        $nextAmount = array_key_exists('amount', $data) ? round((float) $data['amount'], 2) : (float) $tx->amount;
        $nextCurrency = array_key_exists('currency', $data) ? strtoupper((string) $data['currency']) : strtoupper((string) $tx->currency);
        if (array_key_exists('amount', $data) || array_key_exists('currency', $data)) {
            $rate = (float) ($tx->exchange_rate_snapshot ?: $this->resolveExchangeRate($shop));
            $updates['amount'] = $nextAmount;
            $updates['currency'] = $nextCurrency;
            $updates['amount_usd'] = $this->convertToUsd($nextAmount, $nextCurrency, $rate);
            $updates['exchange_rate_snapshot'] = $rate;
        }

        $tx->update($updates);
        $tx->load('creator:id,name');

        ActivityLogger::record('financial_transaction_updated', $request->user(), 'financial_transaction', $tx->id, [
            'changed' => array_keys($updates),
        ], $request, (int) $shop->id);

        return response()->json([
            'data' => $tx->toApiArray(),
        ]);
    }

    public function destroy(Request $request, int $transactionId): JsonResponse
    {
        $shop = $this->requireShop($request);
        $tx = FinancialTransaction::query()
            ->where('shop_id', $shop->id)
            ->findOrFail($transactionId);

        $meta = [
            'type' => $tx->type,
            'category' => $tx->category,
            'title' => $tx->title,
            'amount' => $tx->amount,
            'currency' => $tx->currency,
        ];
        $tx->delete();

        ActivityLogger::record('financial_transaction_deleted', $request->user(), 'financial_transaction', $transactionId, $meta, $request, (int) $shop->id);

        return response()->json([
            'message' => 'Financial transaction deleted.',
        ]);
    }

    private function requireShop(Request $request): Shop
    {
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if (! $shop && $request->user()?->shop_id) {
            $shop = Shop::query()->find($request->user()->shop_id);
        }

        abort_unless($shop !== null, 403, 'No active shop found for this request.');

        return $shop;
    }

    private function resolveExchangeRate(Shop $shop): float
    {
        $rate = (float) ($shop->exchange_rate ?? 4000.0);

        return $rate > 0 ? round($rate, 2) : 4000.0;
    }

    private function convertToUsd(float $amount, string $currency, float $exchangeRate): float
    {
        if (strtoupper($currency) === FinancialTransaction::CURRENCY_KHR) {
            return round($amount / ($exchangeRate > 0 ? $exchangeRate : 4000.0), 2);
        }

        return round($amount, 2);
    }
}
