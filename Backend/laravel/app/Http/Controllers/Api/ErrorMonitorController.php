<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shop;
use App\Services\ErrorMonitorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

class ErrorMonitorController extends Controller
{
    public function __construct(private readonly ErrorMonitorService $monitor) {}

    public function clientConfig(): JsonResponse
    {
        return response()->json(['enabled' => $this->monitor->enabled()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function browserError(Request $request): JsonResponse
    {
        abort_unless($this->monitor->enabled(), 404);
        try {
            $this->monitor->captureBrowserError($request);
        } catch (ValidationException|HttpExceptionInterface $exception) {
            throw $exception;
        } catch (Throwable $exception) {
            Log::warning('Browser error monitor ingestion failed.', ['exception' => $exception::class]);

            return response()->json(['recorded' => false, 'message' => 'Error monitor temporarily unavailable.'], 202);
        }

        return response()->json(['recorded' => true], 202);
    }

    public function dashboard(Request $request): JsonResponse
    {
        $this->ensureEnabled();
        $filters = $request->validate(['period' => ['sometimes', 'in:7,30']]);
        $period = (int) ($filters['period'] ?? 7);
        $timezone = config('services.error_monitor.timezone', 'Asia/Phnom_Penh');
        $today = Carbon::now($timezone)->startOfDay();
        $start = $today->copy()->subDays($period - 1);
        $periodStartUtc = $start->copy()->setTimezone('UTC');
        $periodEndUtc = $today->copy()->endOfDay()->setTimezone('UTC');
        $daily = DB::table('error_monitor_daily_counts')
            ->whereBetween('day', [$start->toDateString(), $today->toDateString()])
            ->get()
            ->groupBy('source');
        $series = [];
        for ($offset = 0; $offset < $period; $offset++) {
            $day = $start->copy()->addDays($offset)->toDateString();
            $series[$day] = ['date' => $day, 'total' => 0, 'open' => null, 'backend' => 0, 'frontend' => 0, 'shops' => 0, 'fixed' => 0, 'system_health' => null, 'api_health' => null];
        }
        foreach ($daily as $source => $rows) {
            foreach ($rows as $row) {
                $day = (string) $row->day;
                if (! isset($series[$day])) {
                    continue;
                }
                if (in_array($source, ['backend', 'frontend'], true)) {
                    $series[$day][$source] += (int) $row->occurrence_count;
                    $series[$day]['total'] += (int) $row->occurrence_count;
                    $series[$day]['fixed'] += (int) $row->fixed_error_count;
                } elseif ((int) $row->sample_count > 0) {
                    $series[$day][$source] = round(((int) $row->healthy_count / (int) $row->sample_count) * 100, 1);
                }
            }
        }

        $shopRows = DB::table('monitored_errors')
            ->whereNotNull('shop_id')
            ->whereBetween('last_seen_at', [$periodStartUtc, $periodEndUtc])
            ->get(['shop_id', 'last_seen_at']);
        foreach ($shopRows->groupBy(fn ($row) => Carbon::parse($row->last_seen_at, 'UTC')->setTimezone($timezone)->toDateString()) as $day => $rows) {
            if (isset($series[$day])) {
                $series[$day]['shops'] = $rows->pluck('shop_id')->unique()->count();
            }
        }
        $openTransitions = DB::table('error_monitor_daily_counts')
            ->whereIn('source', ['backend', 'frontend'])
            ->where('day', '<=', $today->toDateString())
            ->select('day')
            ->selectRaw('SUM(new_error_count) as new_error_count, SUM(fixed_error_count) as fixed_error_count')
            ->groupBy('day')
            ->orderBy('day')
            ->get();
        $openCountsByDay = [];
        $runningOpenCount = 0;
        foreach ($openTransitions as $transition) {
            $runningOpenCount += (int) $transition->new_error_count - (int) $transition->fixed_error_count;
            $openCountsByDay[(string) $transition->day] = max(0, $runningOpenCount);
        }
        $lastKnownOpenCount = null;
        foreach ($openCountsByDay as $day => $count) {
            if ($day < $start->toDateString()) {
                $lastKnownOpenCount = $count;
            }
        }
        foreach ($series as $day => &$point) {
            if (array_key_exists($day, $openCountsByDay)) {
                $lastKnownOpenCount = $openCountsByDay[$day];
            }
            if ($lastKnownOpenCount !== null) {
                $point['open'] = $lastKnownOpenCount;
            }
        }
        unset($point);

        $errorGroups = DB::table('monitored_errors');
        $hasAnyData = (clone $errorGroups)->exists();
        $periodGroups = (clone $errorGroups)->whereBetween('last_seen_at', [$periodStartUtc, $periodEndUtc]);
        $open = (clone $errorGroups)->where('status', 'open')->count();
        $fixed = DB::table('error_monitor_daily_counts')
            ->whereIn('source', ['backend', 'frontend'])
            ->whereBetween('day', [$start->toDateString(), $today->toDateString()])
            ->sum('fixed_error_count');
        $hasPeriodData = (clone $periodGroups)->exists() || $fixed > 0;
        if (! $hasPeriodData) {
            foreach ($series as &$point) {
                $point['total'] = null;
                $point['backend'] = null;
                $point['frontend'] = null;
                $point['shops'] = null;
                $point['fixed'] = null;
            }
            unset($point);
        }
        $shops = (clone $errorGroups)->whereNotNull('shop_id')
            ->whereBetween('last_seen_at', [$periodStartUtc, $periodEndUtc])
            ->distinct()->count('shop_id');
        $backend = (int) $daily->get('backend', collect())->sum('occurrence_count');
        $frontend = (int) $daily->get('frontend', collect())->sum('occurrence_count');

        return response()->json([
            'period' => $period,
            'timezone' => $timezone,
            'metrics' => [
                'open_errors' => $hasAnyData ? $open : null,
                'errors_per_day' => $hasPeriodData ? round(array_sum(array_map(
                    static fn (array $point): int => (int) ($point['total'] ?? 0),
                    $series,
                )) / $period, 1) : null,
                'affected_shops' => $hasPeriodData ? $shops : null,
                'fixed_errors' => $hasPeriodData ? (int) $fixed : null,
                'backend_errors' => $hasPeriodData ? $backend : null,
                'frontend_errors' => $hasPeriodData ? $frontend : null,
                'system_health' => $this->healthPercent($daily->get('system_health', collect())),
                'api_health' => $this->healthPercent($daily->get('api_health', collect())),
            ],
            'series' => array_values($series),
            'shops' => Shop::query()->select(['id', 'name'])->orderBy('name')->get(),
        ])->header('Cache-Control', 'no-store, private');
    }

    public function errors(Request $request): JsonResponse
    {
        $this->ensureEnabled();
        $filters = $request->validate([
            'status' => ['nullable', 'in:open,fixed'],
            'source' => ['nullable', 'in:backend,frontend'],
            'shop' => ['nullable', 'integer', 'min:1'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'search' => ['nullable', 'string', 'max:120'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'in:20,50,100'],
        ]);
        $timezone = config('services.error_monitor.timezone', 'Asia/Phnom_Penh');
        $perPage = (int) ($filters['per_page'] ?? 20);
        $query = DB::table('monitored_errors')
            ->leftJoin('shops', 'shops.id', '=', 'monitored_errors.shop_id')
            ->select('monitored_errors.*', 'shops.name as shop_name')
            ->when($filters['status'] ?? null, fn ($query, $status) => $query->where('monitored_errors.status', $status))
            ->when($filters['source'] ?? null, fn ($query, $source) => $query->where('monitored_errors.source', $source))
            ->when($filters['shop'] ?? null, fn ($query, $shop) => $query->where('monitored_errors.shop_id', $shop))
            ->when($filters['date'] ?? null, function ($query, $date) use ($timezone): void {
                $dateStart = Carbon::createFromFormat('Y-m-d', $date, $timezone)->startOfDay()->setTimezone('UTC');
                $dateEnd = Carbon::createFromFormat('Y-m-d', $date, $timezone)->endOfDay()->setTimezone('UTC');
                $query->whereBetween('monitored_errors.last_seen_at', [$dateStart, $dateEnd]);
            })
            ->when($filters['search'] ?? null, function ($query, $search): void {
                $term = '%'.addcslashes($search, '%_\\').'%';
                $query->where(function ($query) use ($term): void {
                    $query->where('monitored_errors.message', 'like', $term)
                        ->orWhere('monitored_errors.file', 'like', $term)
                        ->orWhere('monitored_errors.page', 'like', $term);
                });
            });
        $page = (int) ($filters['page'] ?? 1);
        $paginator = $query->orderByDesc('monitored_errors.last_seen_at')
            ->orderByDesc('monitored_errors.id')
            ->paginate($perPage, ['*'], 'page', $page);

        return response()->json($paginator)->header('Cache-Control', 'no-store, private');
    }

    public function markFixed(int $errorId): JsonResponse
    {
        $this->ensureEnabled();
        abort_unless($this->monitor->markFixed($errorId), 404, 'Open error not found.');

        return response()->json(['fixed' => true]);
    }

    public function testBackend(): never
    {
        $this->ensureEnabled();
        $code = collect(range(1, 12))->map(fn () => chr(65 + random_int(0, 25)))->implode('');
        throw new \RuntimeException("TEST backend error {$code}");
    }

    private function ensureEnabled(): void
    {
        abort_unless($this->monitor->enabled(), 404);
    }

    private function healthPercent(iterable $rows): ?float
    {
        $healthy = 0;
        $samples = 0;
        foreach ($rows as $row) {
            $healthy += (int) $row->healthy_count;
            $samples += (int) $row->sample_count;
        }

        return $samples > 0 ? round(($healthy / $samples) * 100, 1) : null;
    }
}
