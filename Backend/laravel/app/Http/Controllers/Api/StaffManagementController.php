<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shop;
use App\Models\StaffAttendanceLog;
use App\Models\StaffMember;
use App\Services\ActivityLogger;
use App\Support\ShopContext;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class StaffManagementController extends Controller
{
    private const QR_PREFIX = 'goodday-staff:';

    private const SCAN_COOLDOWN_SECONDS = 60;

    private function resolveShopOrFail(Request $request): Shop
    {
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if (! $shop && $request->user()?->shop_id) {
            $shop = Shop::query()->find($request->user()->shop_id);
        }
        abort_if(! $shop, 403, 'No active shop found.');

        return $shop;
    }

    private function cafeTimezone(): string
    {
        return (string) config('app.cafe_timezone', 'Asia/Bangkok');
    }

    private function parseQrToken(string $raw): string
    {
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return '';
        }
        if (str_starts_with($trimmed, self::QR_PREFIX)) {
            $trimmed = urldecode(substr($trimmed, strlen(self::QR_PREFIX)));
        }
        $trimmed = trim($trimmed);

        return preg_match('/^[a-f0-9]{24,64}$/i', $trimmed) ? strtolower($trimmed) : '';
    }

    private function generateEmployeeCode(int $shopId): string
    {
        $existing = StaffMember::query()
            ->where('shop_id', $shopId)
            ->pluck('employee_code')
            ->all();

        $max = 0;
        foreach ($existing as $code) {
            if (preg_match('/(\d+)$/', (string) $code, $m)) {
                $num = (int) $m[1];
                if ($num > $max) {
                    $max = $num;
                }
            }
        }

        $next = $max + 1;
        do {
            $candidate = sprintf('STF-%03d', $next);
            $next++;
        } while (in_array($candidate, $existing, true));

        return $candidate;
    }

    /**
     * Evaluate status and late minutes strictly from the server clock in shop timezone.
     *
     * @return array{status: string, lateMinutes: int}
     */
    private function evaluateStatus(StaffMember $member, string $action, CarbonImmutable $nowLocal): array
    {
        $dateStr = $nowLocal->format('Y-m-d');
        $tz = $nowLocal->getTimezone();

        if ($action === StaffAttendanceLog::ACTION_CHECK_IN) {
            $startParts = substr((string) ($member->schedule_start ?: '08:00:00'), 0, 5);
            $scheduledStart = CarbonImmutable::createFromFormat('Y-m-d H:i', "{$dateStr} {$startParts}", $tz);
            $grace = max(0, (int) ($member->late_grace_minutes ?? 10));
            $deadline = $scheduledStart->addMinutes($grace);

            if ($nowLocal->gt($deadline)) {
                $lateMinutes = max(1, (int) $scheduledStart->diffInMinutes($nowLocal));

                return [
                    'status' => StaffAttendanceLog::STATUS_LATE,
                    'lateMinutes' => $lateMinutes,
                ];
            }

            return [
                'status' => StaffAttendanceLog::STATUS_ON_TIME,
                'lateMinutes' => 0,
            ];
        }

        $endParts = substr((string) ($member->schedule_end ?: '17:00:00'), 0, 5);
        $scheduledEnd = CarbonImmutable::createFromFormat('Y-m-d H:i', "{$dateStr} {$endParts}", $tz);

        if ($nowLocal->lt($scheduledEnd)) {
            return [
                'status' => StaffAttendanceLog::STATUS_EARLY_LEAVE,
                'lateMinutes' => 0,
            ];
        }

        return [
            'status' => StaffAttendanceLog::STATUS_COMPLETED,
            'lateMinutes' => 0,
        ];
    }

    /**
     * Public kiosk metadata for /attendance/{slug} (no login required, never leaks staff list or tokens).
     */
    public function publicInfo(string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', strtolower(trim($slug)))->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.', 'code' => 'SHOP_NOT_FOUND'], 404);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'This shop attendance page is unavailable because its subscription expired.'
                    : 'This shop attendance page is currently suspended.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
            ], 403);
        }

        if (! $shop->isPro() || ! (bool) ($shop->allow_staff_management ?? false)) {
            return response()->json([
                'message' => 'Staff attendance QR kiosk is not enabled for this shop.',
                'code' => 'STAFF_PRO_REQUIRED',
                'shop' => [
                    'id' => $shop->id,
                    'slug' => $shop->slug,
                    'name' => $shop->name,
                    'logoUrl' => $shop->logo_url,
                ],
            ], 403);
        }

        $tz = $this->cafeTimezone();
        $nowLocal = CarbonImmutable::now($tz);

        return response()->json([
            'shop' => [
                'id' => (int) $shop->id,
                'slug' => (string) $shop->slug,
                'name' => (string) $shop->name,
                'logoUrl' => $shop->logo_url,
            ],
            'timezone' => $tz,
            'cafeDate' => $nowLocal->format('Y-m-d'),
            'serverTime' => $nowLocal->toISOString(),
        ]);
    }

    /**
     * Public no-login QR scan / upload check-in & check-out endpoint for /attendance/{slug}.
     */
    public function publicScan(Request $request, string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', strtolower(trim($slug)))->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.', 'code' => 'SHOP_NOT_FOUND'], 404);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'This shop subscription has expired.'
                    : 'This shop is currently suspended.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
            ], 403);
        }

        if (! $shop->isPro() || ! (bool) ($shop->allow_staff_management ?? false)) {
            return response()->json([
                'message' => 'Staff attendance QR kiosk is not enabled for this shop.',
                'code' => 'STAFF_PRO_REQUIRED',
            ], 403);
        }

        $data = $request->validate([
            'qrToken' => ['required', 'string', 'max:256'],
            'method' => ['sometimes', Rule::in([StaffAttendanceLog::METHOD_CAMERA, StaffAttendanceLog::METHOD_UPLOAD])],
            'action' => ['sometimes', Rule::in(['auto', StaffAttendanceLog::ACTION_CHECK_IN, StaffAttendanceLog::ACTION_CHECK_OUT])],
        ]);

        $token = $this->parseQrToken((string) $data['qrToken']);
        if ($token === '') {
            return response()->json([
                'message' => 'Invalid staff QR code.',
                'code' => 'INVALID_QR',
            ], 422);
        }

        $method = (string) ($data['method'] ?? StaffAttendanceLog::METHOD_CAMERA);
        $requestedAction = (string) ($data['action'] ?? 'auto');

        return app(ShopContext::class)->runWithoutScope(function () use ($request, $shop, $token, $method, $requestedAction): JsonResponse {
            $member = StaffMember::query()
                ->where('shop_id', $shop->id)
                ->where('qr_token', $token)
                ->first();

            if (! $member) {
                return response()->json([
                    'message' => 'Staff QR code not recognized for this shop.',
                    'code' => 'STAFF_NOT_FOUND',
                ], 404);
            }

            if (! $member->active) {
                return response()->json([
                    'message' => 'This staff account is inactive. Please contact your shop admin.',
                    'code' => 'STAFF_INACTIVE',
                ], 403);
            }

            $tz = $this->cafeTimezone();
            $nowLocal = CarbonImmutable::now($tz);
            $today = $nowLocal->format('Y-m-d');

            $latestToday = StaffAttendanceLog::query()
                ->where('shop_id', $shop->id)
                ->where('staff_member_id', $member->id)
                ->whereDate('attendance_date', $today)
                ->orderByDesc('scanned_at')
                ->orderByDesc('id')
                ->first();

            // Cooldown prevents accidental double scans from continuous camera readers.
            if ($latestToday && $latestToday->scanned_at && $latestToday->scanned_at->diffInSeconds(now()) < self::SCAN_COOLDOWN_SECONDS) {
                $wait = self::SCAN_COOLDOWN_SECONDS - $latestToday->scanned_at->diffInSeconds(now());

                return response()->json([
                    'message' => "Already recorded moments ago. Please wait {$wait}s before scanning again.",
                    'code' => 'SCAN_COOLDOWN',
                    'retryAfterSeconds' => $wait,
                ], 429);
            }

            $hasCheckIn = StaffAttendanceLog::query()
                ->where('shop_id', $shop->id)
                ->where('staff_member_id', $member->id)
                ->whereDate('attendance_date', $today)
                ->where('action', StaffAttendanceLog::ACTION_CHECK_IN)
                ->exists();

            $hasCheckOut = StaffAttendanceLog::query()
                ->where('shop_id', $shop->id)
                ->where('staff_member_id', $member->id)
                ->whereDate('attendance_date', $today)
                ->where('action', StaffAttendanceLog::ACTION_CHECK_OUT)
                ->exists();

            if ($requestedAction === 'auto') {
                if (! $hasCheckIn) {
                    $resolvedAction = StaffAttendanceLog::ACTION_CHECK_IN;
                } elseif (! $hasCheckOut) {
                    $resolvedAction = StaffAttendanceLog::ACTION_CHECK_OUT;
                } else {
                    return response()->json([
                        'message' => 'You have already checked in and checked out today.',
                        'code' => 'ALREADY_COMPLETED',
                        'staffName' => $member->full_name,
                        'employeeCode' => $member->employee_code,
                    ], 409);
                }
            } else {
                $resolvedAction = $requestedAction;
            }

            $evaluation = $this->evaluateStatus($member, $resolvedAction, $nowLocal);

            $log = StaffAttendanceLog::query()->create([
                'shop_id' => $shop->id,
                'staff_member_id' => $member->id,
                'attendance_date' => $today,
                'action' => $resolvedAction,
                'scanned_at' => $nowLocal->utc(),
                'method' => $method,
                'status' => $evaluation['status'],
                'late_minutes' => $evaluation['lateMinutes'],
                'ip_address' => substr((string) $request->ip(), 0, 45),
                'user_agent' => substr((string) $request->userAgent(), 0, 255),
            ]);

            return response()->json([
                'message' => $resolvedAction === StaffAttendanceLog::ACTION_CHECK_IN
                    ? 'Check-in recorded successfully.'
                    : 'Check-out recorded successfully.',
                'record' => [
                    'id' => (int) $log->id,
                    'staffName' => (string) $member->full_name,
                    'employeeCode' => (string) $member->employee_code,
                    'roleTitle' => (string) ($member->role_title ?: 'Staff'),
                    'action' => $resolvedAction,
                    'method' => $method,
                    'status' => $evaluation['status'],
                    'lateMinutes' => $evaluation['lateMinutes'],
                    'attendanceDate' => $today,
                    'scannedAt' => $nowLocal->utc()->toISOString(),
                    'scannedAtLocal' => $nowLocal->format('H:i:s'),
                ],
            ], 201);
        });
    }

    /**
     * List staff members with today's attendance snapshot + KPI totals.
     */
    public function members(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $search = trim((string) $request->query('search', ''));
        $statusFilter = trim((string) $request->query('status', ''));
        $today = CarbonImmutable::now($this->cafeTimezone())->format('Y-m-d');

        $members = StaffMember::query()
            ->where('shop_id', $shop->id)
            ->when($search !== '', function ($q) use ($search): void {
                $q->where(function ($sub) use ($search): void {
                    $sub->where('full_name', 'like', "%{$search}%")
                        ->orWhere('employee_code', 'like', "%{$search}%")
                        ->orWhere('role_title', 'like', "%{$search}%")
                        ->orWhere('phone', 'like', "%{$search}%");
                });
            })
            ->when($statusFilter === 'active', fn ($q) => $q->where('active', true))
            ->when($statusFilter === 'inactive', fn ($q) => $q->where('active', false))
            ->orderByDesc('active')
            ->orderBy('full_name')
            ->get();

        $todayLogs = StaffAttendanceLog::query()
            ->where('shop_id', $shop->id)
            ->whereDate('attendance_date', $today)
            ->orderBy('scanned_at')
            ->get()
            ->groupBy('staff_member_id');

        $allActiveCount = StaffMember::query()->where('shop_id', $shop->id)->where('active', true)->count();
        $presentIds = [];
        $lateIds = [];
        $checkedOutIds = [];

        foreach ($todayLogs as $memberId => $logs) {
            $firstIn = $logs->firstWhere('action', StaffAttendanceLog::ACTION_CHECK_IN);
            $lastOut = $logs->where('action', StaffAttendanceLog::ACTION_CHECK_OUT)->last();
            if ($firstIn) {
                $presentIds[$memberId] = true;
                if ($firstIn->status === StaffAttendanceLog::STATUS_LATE) {
                    $lateIds[$memberId] = true;
                }
            }
            if ($lastOut) {
                $checkedOutIds[$memberId] = true;
            }
        }

        return response()->json([
            'data' => $members->map(function (StaffMember $member) use ($todayLogs): array {
                $logs = $todayLogs->get($member->id) ?? collect();
                $firstIn = $logs->firstWhere('action', StaffAttendanceLog::ACTION_CHECK_IN);
                $lastOut = $logs->where('action', StaffAttendanceLog::ACTION_CHECK_OUT)->last();

                return [
                    ...$member->toApiArray(true),
                    'todayStatus' => $lastOut
                        ? 'checked_out'
                        : ($firstIn ? ($firstIn->status === StaffAttendanceLog::STATUS_LATE ? 'late' : 'present') : 'absent'),
                    'todayCheckIn' => $firstIn ? $firstIn->toApiArray() : null,
                    'todayCheckOut' => $lastOut ? $lastOut->toApiArray() : null,
                ];
            })->values(),
            'summary' => [
                'date' => $today,
                'totalActiveStaff' => $allActiveCount,
                'presentToday' => count($presentIds),
                'lateToday' => count($lateIds),
                'checkedOutToday' => count($checkedOutIds),
            ],
            'kioskPath' => '/attendance/'.rawurlencode($shop->slug),
        ]);
    }

    public function storeMember(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $data = $request->validate([
            'fullName' => ['required', 'string', 'max:120'],
            'employeeCode' => ['nullable', 'string', 'max:32', Rule::unique('staff_members', 'employee_code')->where('shop_id', $shop->id)],
            'roleTitle' => ['nullable', 'string', 'max:80'],
            'phone' => ['nullable', 'string', 'max:40'],
            'scheduleStart' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'scheduleEnd' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'lateGraceMinutes' => ['nullable', 'integer', 'min:0', 'max:180'],
            'active' => ['sometimes', 'boolean'],
        ]);

        $employeeCode = filled($data['employeeCode'] ?? null)
            ? strtoupper(trim((string) $data['employeeCode']))
            : $this->generateEmployeeCode((int) $shop->id);

        $member = StaffMember::query()->create([
            'shop_id' => $shop->id,
            'employee_code' => $employeeCode,
            'full_name' => trim((string) $data['fullName']),
            'role_title' => filled($data['roleTitle'] ?? null) ? trim((string) $data['roleTitle']) : 'Staff',
            'phone' => filled($data['phone'] ?? null) ? trim((string) $data['phone']) : null,
            'schedule_start' => isset($data['scheduleStart']) ? substr($data['scheduleStart'], 0, 5).':00' : '08:00:00',
            'schedule_end' => isset($data['scheduleEnd']) ? substr($data['scheduleEnd'], 0, 5).':00' : '17:00:00',
            'late_grace_minutes' => (int) ($data['lateGraceMinutes'] ?? 10),
            'qr_token' => StaffMember::generateQrToken(),
            'active' => (bool) ($data['active'] ?? true),
            'created_by' => $request->user()?->id,
        ]);

        ActivityLogger::record('staff_member_created', $request->user(), 'staff_member', $member->id, [
            'employeeCode' => $member->employee_code,
            'fullName' => $member->full_name,
        ], $request, (int) $shop->id);

        return response()->json(['member' => $member->toApiArray(true)], 201);
    }

    public function updateMember(Request $request, int $memberId): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail($memberId);

        $data = $request->validate([
            'fullName' => ['sometimes', 'required', 'string', 'max:120'],
            'employeeCode' => ['sometimes', 'required', 'string', 'max:32', Rule::unique('staff_members', 'employee_code')->where('shop_id', $shop->id)->ignore($member->id)],
            'roleTitle' => ['nullable', 'string', 'max:80'],
            'phone' => ['nullable', 'string', 'max:40'],
            'scheduleStart' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'scheduleEnd' => ['nullable', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'lateGraceMinutes' => ['nullable', 'integer', 'min:0', 'max:180'],
            'active' => ['sometimes', 'boolean'],
        ]);

        $updates = [];
        if (array_key_exists('fullName', $data)) {
            $updates['full_name'] = trim((string) $data['fullName']);
        }
        if (array_key_exists('employeeCode', $data)) {
            $updates['employee_code'] = strtoupper(trim((string) $data['employeeCode']));
        }
        if (array_key_exists('roleTitle', $data)) {
            $updates['role_title'] = filled($data['roleTitle']) ? trim((string) $data['roleTitle']) : 'Staff';
        }
        if (array_key_exists('phone', $data)) {
            $updates['phone'] = filled($data['phone']) ? trim((string) $data['phone']) : null;
        }
        if (array_key_exists('scheduleStart', $data) && $data['scheduleStart']) {
            $updates['schedule_start'] = substr($data['scheduleStart'], 0, 5).':00';
        }
        if (array_key_exists('scheduleEnd', $data) && $data['scheduleEnd']) {
            $updates['schedule_end'] = substr($data['scheduleEnd'], 0, 5).':00';
        }
        if (array_key_exists('lateGraceMinutes', $data) && $data['lateGraceMinutes'] !== null) {
            $updates['late_grace_minutes'] = (int) $data['lateGraceMinutes'];
        }
        if (array_key_exists('active', $data)) {
            $updates['active'] = (bool) $data['active'];
        }

        $member->update($updates);

        ActivityLogger::record('staff_member_updated', $request->user(), 'staff_member', $member->id, [
            'employeeCode' => $member->employee_code,
        ], $request, (int) $shop->id);

        return response()->json(['member' => $member->refresh()->toApiArray(true)]);
    }

    public function deleteMember(Request $request, int $memberId): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail($memberId);

        $code = $member->employee_code;
        $name = $member->full_name;
        $member->delete();

        ActivityLogger::record('staff_member_deleted', $request->user(), 'staff_member', $memberId, [
            'employeeCode' => $code,
            'fullName' => $name,
        ], $request, (int) $shop->id);

        return response()->json(['message' => 'Staff member removed.']);
    }

    public function rotateQrToken(Request $request, int $memberId): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail($memberId);

        $member->update(['qr_token' => StaffMember::generateQrToken()]);

        ActivityLogger::record('staff_qr_rotated', $request->user(), 'staff_member', $member->id, [
            'employeeCode' => $member->employee_code,
        ], $request, (int) $shop->id);

        return response()->json([
            'message' => 'New personal QR code generated.',
            'member' => $member->refresh()->toApiArray(true),
        ]);
    }

    /**
     * Paginated attendance logs for admin analysis.
     */
    public function attendance(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $fromDate = trim((string) $request->query('from_date', ''));
        $toDate = trim((string) $request->query('to_date', ''));
        $staffId = $request->query('staff_id');
        $action = trim((string) $request->query('action', ''));
        $status = trim((string) $request->query('status', ''));
        $search = trim((string) $request->query('search', ''));
        $perPage = (int) $request->query('per_page', 20);
        if (! in_array($perPage, [20, 50, 100], true)) {
            $perPage = 20;
        }

        $query = StaffAttendanceLog::query()
            ->with('staffMember:id,full_name,employee_code,role_title')
            ->where('shop_id', $shop->id)
            ->when(preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate), fn ($q) => $q->whereDate('attendance_date', '>=', $fromDate))
            ->when(preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate), fn ($q) => $q->whereDate('attendance_date', '<=', $toDate))
            ->when(is_numeric($staffId) && (int) $staffId > 0, fn ($q) => $q->where('staff_member_id', (int) $staffId))
            ->when(in_array($action, [StaffAttendanceLog::ACTION_CHECK_IN, StaffAttendanceLog::ACTION_CHECK_OUT], true), fn ($q) => $q->where('action', $action))
            ->when(in_array($status, [
                StaffAttendanceLog::STATUS_ON_TIME,
                StaffAttendanceLog::STATUS_LATE,
                StaffAttendanceLog::STATUS_EARLY_LEAVE,
                StaffAttendanceLog::STATUS_COMPLETED,
            ], true), fn ($q) => $q->where('status', $status))
            ->when($search !== '', function ($q) use ($search): void {
                $q->whereHas('staffMember', function ($sub) use ($search): void {
                    $sub->where('full_name', 'like', "%{$search}%")
                        ->orWhere('employee_code', 'like', "%{$search}%");
                });
            })
            ->orderByDesc('scanned_at')
            ->orderByDesc('id');

        $paginated = $query->paginate($perPage);

        return response()->json([
            'data' => collect($paginated->items())->map(fn (StaffAttendanceLog $log): array => $log->toApiArray())->values(),
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
                'from' => $paginated->firstItem() ?? 0,
                'to' => $paginated->lastItem() ?? 0,
            ],
        ]);
    }

    /**
     * Admin manual attendance entry (e.g. when a staff member forgets their phone/QR).
     */
    public function storeManualAttendance(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $data = $request->validate([
            'staffMemberId' => ['required', 'integer'],
            'action' => ['required', Rule::in([StaffAttendanceLog::ACTION_CHECK_IN, StaffAttendanceLog::ACTION_CHECK_OUT])],
            'notes' => ['nullable', 'string', 'max:255'],
        ]);

        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail((int) $data['staffMemberId']);
        $nowLocal = CarbonImmutable::now($this->cafeTimezone());
        $evaluation = $this->evaluateStatus($member, $data['action'], $nowLocal);

        $log = DB::transaction(fn () => StaffAttendanceLog::query()->create([
            'shop_id' => $shop->id,
            'staff_member_id' => $member->id,
            'attendance_date' => $nowLocal->format('Y-m-d'),
            'action' => $data['action'],
            'scanned_at' => $nowLocal->utc(),
            'method' => StaffAttendanceLog::METHOD_MANUAL,
            'status' => $evaluation['status'],
            'late_minutes' => $evaluation['lateMinutes'],
            'notes' => filled($data['notes'] ?? null) ? trim((string) $data['notes']) : 'Manual entry by admin',
            'ip_address' => substr((string) $request->ip(), 0, 45),
            'user_agent' => substr((string) $request->userAgent(), 0, 255),
        ]));

        $log->load('staffMember:id,full_name,employee_code,role_title');

        return response()->json(['record' => $log->toApiArray()], 201);
    }
}
