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
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use RuntimeException;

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

    private function haversineDistanceMeters(float $lat1, float $lng1, float $lat2, float $lng2): int
    {
        $earthRadius = 6371000.0;
        $dLat = deg2rad($lat2 - $lat1);
        $dLng = deg2rad($lng2 - $lng1);
        $a = sin($dLat / 2) * sin($dLat / 2)
            + cos(deg2rad($lat1)) * cos(deg2rad($lat2))
            * sin($dLng / 2) * sin($dLng / 2);
        $c = 2 * atan2(sqrt($a), sqrt(max(0.0, 1.0 - $a)));

        return (int) round($earthRadius * $c);
    }

    private function hasConfiguredLocation(Shop $shop): bool
    {
        return $shop->attendance_lat !== null && $shop->attendance_lng !== null;
    }

    /** @return array<string, mixed> */
    private function locationConfigArray(Shop $shop, bool $includeCoords = false): array
    {
        $configured = $this->hasConfiguredLocation($shop);
        $radius = max(10, (int) ($shop->attendance_radius_meters ?? 100));

        $payload = [
            'required' => (bool) ($shop->attendance_location_required ?? false),
            'configured' => $configured,
            'radiusMeters' => $radius,
            'label' => $shop->attendance_location_label ?: null,
        ];

        if ($includeCoords) {
            $payload['latitude'] = $configured ? (float) $shop->attendance_lat : null;
            $payload['longitude'] = $configured ? (float) $shop->attendance_lng : null;
        }

        return $payload;
    }

    /**
     * Public kiosk metadata for /attendance/{slug} (no login required, never leaks staff list, tokens, or exact shop coordinates).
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
            'location' => $this->locationConfigArray($shop, false),
        ]);
    }

    /**
     * Public geofence pre-check so the kiosk can display live distance without exposing exact shop coordinates.
     */
    public function publicCheckLocation(Request $request, string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', strtolower(trim($slug)))->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.', 'code' => 'SHOP_NOT_FOUND'], 404);
        }

        if (! $shop->isAccessible() || ! $shop->isPro() || ! (bool) ($shop->allow_staff_management ?? false)) {
            return response()->json([
                'message' => 'Staff attendance QR kiosk is not enabled for this shop.',
                'code' => 'STAFF_PRO_REQUIRED',
            ], 403);
        }

        $data = $request->validate([
            'latitude' => ['required', 'numeric', 'between:-90,90'],
            'longitude' => ['required', 'numeric', 'between:-180,180'],
            'accuracyMeters' => ['nullable', 'numeric', 'min:0', 'max:50000'],
        ]);

        $required = (bool) ($shop->attendance_location_required ?? false);
        $configured = $this->hasConfiguredLocation($shop);
        $radius = max(10, (int) ($shop->attendance_radius_meters ?? 100));

        if (! $configured) {
            return response()->json([
                'required' => $required,
                'configured' => false,
                'allowed' => ! $required,
                'distanceMeters' => null,
                'radiusMeters' => $radius,
                'label' => $shop->attendance_location_label ?: null,
                'code' => $required ? 'LOCATION_NOT_CONFIGURED' : 'OK',
                'message' => $required
                    ? 'Shop attendance location has not been set by admin yet.'
                    : 'Location verification is optional for this shop.',
            ]);
        }

        $distance = $this->haversineDistanceMeters(
            (float) $data['latitude'],
            (float) $data['longitude'],
            (float) $shop->attendance_lat,
            (float) $shop->attendance_lng
        );

        $allowed = ! $required || $distance <= $radius;

        return response()->json([
            'required' => $required,
            'configured' => true,
            'allowed' => $allowed,
            'distanceMeters' => $distance,
            'radiusMeters' => $radius,
            'label' => $shop->attendance_location_label ?: null,
            'code' => $allowed ? 'IN_RANGE' : 'LOCATION_TOO_FAR',
            'message' => $allowed
                ? "Within allowed range ({$distance}m / {$radius}m)."
                : "Location is too far from the shop ({$distance}m away, allowed {$radius}m).",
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
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'accuracyMeters' => ['nullable', 'numeric', 'min:0', 'max:50000'],
        ]);

        $token = $this->parseQrToken((string) $data['qrToken']);
        if ($token === '') {
            return response()->json([
                'message' => 'Invalid staff QR code.',
                'code' => 'INVALID_QR',
            ], 422);
        }

        $scanLat = isset($data['latitude']) && $data['latitude'] !== null ? (float) $data['latitude'] : null;
        $scanLng = isset($data['longitude']) && $data['longitude'] !== null ? (float) $data['longitude'] : null;
        $accuracyMeters = isset($data['accuracyMeters']) && $data['accuracyMeters'] !== null ? (int) round((float) $data['accuracyMeters']) : null;
        $distanceMeters = null;

        $locationRequired = (bool) ($shop->attendance_location_required ?? false);
        $locationConfigured = $this->hasConfiguredLocation($shop);
        $radiusMeters = max(10, (int) ($shop->attendance_radius_meters ?? 100));

        if ($locationRequired) {
            if (! $locationConfigured) {
                return response()->json([
                    'message' => 'Shop attendance location has not been configured by admin yet.',
                    'code' => 'LOCATION_NOT_CONFIGURED',
                ], 403);
            }

            if ($scanLat === null || $scanLng === null) {
                return response()->json([
                    'message' => 'Please turn on your current location (GPS) to scan attendance.',
                    'code' => 'LOCATION_REQUIRED',
                ], 422);
            }

            $distanceMeters = $this->haversineDistanceMeters(
                $scanLat,
                $scanLng,
                (float) $shop->attendance_lat,
                (float) $shop->attendance_lng
            );

            if ($distanceMeters > $radiusMeters) {
                return response()->json([
                    'message' => "Location is too far from the shop ({$distanceMeters}m away, allowed {$radiusMeters}m).",
                    'code' => 'LOCATION_TOO_FAR',
                    'distanceMeters' => $distanceMeters,
                    'radiusMeters' => $radiusMeters,
                ], 403);
            }
        } elseif ($locationConfigured && $scanLat !== null && $scanLng !== null) {
            $distanceMeters = $this->haversineDistanceMeters(
                $scanLat,
                $scanLng,
                (float) $shop->attendance_lat,
                (float) $shop->attendance_lng
            );
        }

        $method = (string) ($data['method'] ?? StaffAttendanceLog::METHOD_CAMERA);
        $requestedAction = (string) ($data['action'] ?? 'auto');

        return app(ShopContext::class)->runWithoutScope(function () use ($request, $shop, $token, $method, $requestedAction, $scanLat, $scanLng, $distanceMeters, $accuracyMeters): JsonResponse {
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
                'scan_lat' => $scanLat,
                'scan_lng' => $scanLng,
                'distance_meters' => $distanceMeters,
                'accuracy_meters' => $accuracyMeters,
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
                    'staffPhotoUrl' => $member->photo_url,
                    'action' => $resolvedAction,
                    'method' => $method,
                    'distanceMeters' => $distanceMeters,
                    'accuracyMeters' => $accuracyMeters,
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
            'locationSettings' => $this->locationConfigArray($shop, true),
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
        $oldPhoto = $member->photo_url;
        $member->delete();
        $this->deleteStoredPhoto($oldPhoto, $memberId);

        ActivityLogger::record('staff_member_deleted', $request->user(), 'staff_member', $memberId, [
            'employeeCode' => $code,
            'fullName' => $name,
        ], $request, (int) $shop->id);

        return response()->json(['message' => 'Staff member removed.']);
    }

    private function deleteStoredPhoto(?string $path, int $memberId): void
    {
        if (! $path || preg_match('#^https?://#i', $path) || str_starts_with($path, '/')) {
            return;
        }
        $normalized = preg_replace('#^storage/#', '', ltrim($path, '/'));
        if ($normalized && ! Storage::disk('public')->delete($normalized)) {
            Log::warning('Unable to delete previous staff profile photo.', ['staff_member_id' => $memberId, 'path' => $normalized]);
        }
    }

    public function uploadMemberPhoto(Request $request, int $memberId): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail($memberId);

        $request->validate([
            'photo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        $oldPhoto = $member->photo_url;
        $path = $request->file('photo')->store("staff-avatars/{$shop->id}", 'public');
        if (! $path) {
            throw new RuntimeException('Unable to save the staff profile photo.');
        }

        $member->update(['photo_url' => $path]);
        if ($oldPhoto && $oldPhoto !== $path) {
            $this->deleteStoredPhoto($oldPhoto, $member->id);
        }

        ActivityLogger::record('staff_photo_updated', $request->user(), 'staff_member', $member->id, [
            'employeeCode' => $member->employee_code,
        ], $request, (int) $shop->id);

        return response()->json([
            'message' => 'Staff profile photo updated.',
            'member' => $member->refresh()->toApiArray(true),
        ]);
    }

    public function deleteMemberPhoto(Request $request, int $memberId): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $member = StaffMember::query()->where('shop_id', $shop->id)->findOrFail($memberId);

        $oldPhoto = $member->photo_url;
        $member->update(['photo_url' => null]);
        $this->deleteStoredPhoto($oldPhoto, $member->id);

        return response()->json([
            'message' => 'Staff profile photo removed.',
            'member' => $member->refresh()->toApiArray(true),
        ]);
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
        $method = trim((string) $request->query('method', ''));
        $search = trim((string) $request->query('search', ''));
        $perPage = (int) $request->query('per_page', 20);
        if (! in_array($perPage, [20, 50, 100], true)) {
            $perPage = 20;
        }

        $query = StaffAttendanceLog::query()
            ->with('staffMember:id,full_name,employee_code,role_title,photo_url')
            ->where('shop_id', $shop->id)
            ->when(preg_match('/^\d{4}-\d{2}-\d{2}$/', $fromDate), fn ($q) => $q->whereDate('attendance_date', '>=', $fromDate))
            ->when(preg_match('/^\d{4}-\d{2}-\d{2}$/', $toDate), fn ($q) => $q->whereDate('attendance_date', '<=', $toDate))
            ->when(is_numeric($staffId) && (int) $staffId > 0, fn ($q) => $q->where('staff_member_id', (int) $staffId))
            ->when(in_array($action, [StaffAttendanceLog::ACTION_CHECK_IN, StaffAttendanceLog::ACTION_CHECK_OUT], true), fn ($q) => $q->where('action', $action))
            ->when(in_array($method, [StaffAttendanceLog::METHOD_CAMERA, StaffAttendanceLog::METHOD_UPLOAD, StaffAttendanceLog::METHOD_MANUAL], true), fn ($q) => $q->where('method', $method))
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

        if ($request->query('view') === 'daily') {
            $page = max(1, (int) $request->query('page', 1));
            $allLogs = $query->get()->map(fn (StaffAttendanceLog $log): array => $log->toApiArray());
            $grouped = $allLogs->groupBy(fn (array $row): string => "{$row['attendanceDate']}|{$row['staffMemberId']}")
                ->map(function ($rows): array {
                    $sortedAsc = $rows->sortBy(fn (array $r) => $r['scannedAt'] ?? $r['scannedAtLocal'] ?? '')->values();
                    $checkIn = $sortedAsc->firstWhere('action', StaffAttendanceLog::ACTION_CHECK_IN);
                    $checkOut = $sortedAsc->where('action', StaffAttendanceLog::ACTION_CHECK_OUT)->last();
                    $latest = $sortedAsc->last();
                    $distanceRow = $sortedAsc->reverse()->first(fn (array $r) => $r['distanceMeters'] !== null);

                    $totalSeconds = null;
                    if ($checkIn && $checkOut && ! empty($checkIn['scannedAt']) && ! empty($checkOut['scannedAt'])) {
                        $diff = strtotime($checkOut['scannedAt']) - strtotime($checkIn['scannedAt']);
                        $totalSeconds = $diff >= 0 ? $diff : null;
                    }

                    return [
                        'id' => "{$latest['attendanceDate']}-{$latest['staffMemberId']}",
                        'staffMemberId' => $latest['staffMemberId'],
                        'staffName' => $latest['staffName'],
                        'employeeCode' => $latest['employeeCode'],
                        'roleTitle' => $latest['roleTitle'],
                        'staffPhotoUrl' => $latest['staffPhotoUrl'] ?? null,
                        'attendanceDate' => $latest['attendanceDate'],
                        'checkInTime' => $checkIn['scannedAtLocal'] ?? null,
                        'checkInAt' => $checkIn['scannedAt'] ?? null,
                        'checkInStatus' => $checkIn['status'] ?? null,
                        'lateMinutes' => (int) ($checkIn['lateMinutes'] ?? 0),
                        'checkOutTime' => $checkOut['scannedAtLocal'] ?? null,
                        'checkOutAt' => $checkOut['scannedAt'] ?? null,
                        'checkOutStatus' => $checkOut['status'] ?? null,
                        'totalSeconds' => $totalSeconds,
                        'method' => $latest['method'] ?? 'camera',
                        'distanceMeters' => $distanceRow['distanceMeters'] ?? null,
                        'accuracyMeters' => $distanceRow['accuracyMeters'] ?? null,
                        'scanCount' => $rows->count(),
                        'latestAt' => $latest['scannedAt'] ?? '',
                        'scans' => $rows->values()->all(),
                    ];
                })
                ->sortByDesc(fn (array $g) => "{$g['attendanceDate']}|{$g['latestAt']}")
                ->values();

            $total = $grouped->count();
            $lastPage = max(1, (int) ceil($total / $perPage));
            $currentPage = min($page, $lastPage);
            $offset = ($currentPage - 1) * $perPage;
            $slice = $grouped->slice($offset, $perPage)->values();

            return response()->json([
                'data' => $slice,
                'view' => 'daily',
                'meta' => [
                    'currentPage' => $currentPage,
                    'lastPage' => $lastPage,
                    'perPage' => $perPage,
                    'total' => $total,
                    'from' => $total > 0 ? $offset + 1 : 0,
                    'to' => $total > 0 ? $offset + $slice->count() : 0,
                ],
            ]);
        }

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

    public function getLocationSettings(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);

        return response()->json([
            'location' => $this->locationConfigArray($shop, true),
        ]);
    }

    public function updateLocationSettings(Request $request): JsonResponse
    {
        $shop = $this->resolveShopOrFail($request);
        $data = $request->validate([
            'required' => ['required', 'boolean'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'radiusMeters' => ['required', 'integer', 'min:10', 'max:5000'],
            'label' => ['nullable', 'string', 'max:120'],
        ]);

        $required = (bool) $data['required'];
        $hasLat = array_key_exists('latitude', $data) && $data['latitude'] !== null && $data['latitude'] !== '';
        $hasLng = array_key_exists('longitude', $data) && $data['longitude'] !== null && $data['longitude'] !== '';

        if ($hasLat !== $hasLng) {
            return response()->json([
                'message' => 'Enter both latitude and longitude for the shop location.',
            ], 422);
        }

        if ($required && (! $hasLat || ! $hasLng)) {
            return response()->json([
                'message' => 'Set the shop latitude and longitude before requiring GPS attendance.',
            ], 422);
        }

        $shop->update([
            'attendance_location_required' => $required,
            'attendance_lat' => $hasLat ? round((float) $data['latitude'], 7) : null,
            'attendance_lng' => $hasLng ? round((float) $data['longitude'], 7) : null,
            'attendance_radius_meters' => (int) $data['radiusMeters'],
            'attendance_location_label' => filled($data['label'] ?? null) ? trim((string) $data['label']) : null,
        ]);

        ActivityLogger::record('staff_location_updated', $request->user(), 'shop', $shop->id, [
            'required' => $required,
            'radiusMeters' => (int) $data['radiusMeters'],
            'configured' => $hasLat && $hasLng,
        ], $request, (int) $shop->id);

        return response()->json([
            'message' => 'Attendance location settings saved.',
            'location' => $this->locationConfigArray($shop->refresh(), true),
        ]);
    }
}
