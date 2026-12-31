<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'shop_id',
    'staff_member_id',
    'attendance_date',
    'action',
    'scanned_at',
    'method',
    'scan_lat',
    'scan_lng',
    'distance_meters',
    'accuracy_meters',
    'status',
    'late_minutes',
    'notes',
    'ip_address',
    'user_agent',
])]
class StaffAttendanceLog extends Model
{
    use BelongsToShop;

    public const ACTION_CHECK_IN = 'check_in';

    public const ACTION_CHECK_OUT = 'check_out';

    public const METHOD_CAMERA = 'camera';

    public const METHOD_UPLOAD = 'upload';

    public const METHOD_MANUAL = 'manual';

    public const STATUS_ON_TIME = 'on_time';

    public const STATUS_LATE = 'late';

    public const STATUS_EARLY_LEAVE = 'early_leave';

    public const STATUS_COMPLETED = 'completed';

    protected $table = 'staff_attendance_logs';

    protected function casts(): array
    {
        return [
            'shop_id' => 'integer',
            'staff_member_id' => 'integer',
            'attendance_date' => 'date:Y-m-d',
            'scanned_at' => 'datetime',
            'scan_lat' => 'float',
            'scan_lng' => 'float',
            'distance_meters' => 'integer',
            'accuracy_meters' => 'integer',
            'late_minutes' => 'integer',
        ];
    }

    public function staffMember(): BelongsTo
    {
        return $this->belongsTo(StaffMember::class, 'staff_member_id');
    }

    /** @return array<string, mixed> */
    public function toApiArray(): array
    {
        $timezone = (string) config('app.cafe_timezone', 'Asia/Bangkok');
        $scannedLocal = $this->scanned_at
            ? CarbonImmutable::instance($this->scanned_at)->setTimezone($timezone)
            : null;
        $member = $this->relationLoaded('staffMember') ? $this->staffMember : null;

        return [
            'id' => (int) $this->id,
            'shopId' => (int) $this->shop_id,
            'staffMemberId' => (int) $this->staff_member_id,
            'staffName' => $member?->full_name,
            'employeeCode' => $member?->employee_code,
            'roleTitle' => $member?->role_title,
            'staffPhotoUrl' => $member?->photo_url,
            'attendanceDate' => $this->attendance_date?->format('Y-m-d') ?? (string) $this->getRawOriginal('attendance_date'),
            'action' => (string) $this->action,
            'scannedAt' => $this->scanned_at?->toISOString(),
            'scannedAtLocal' => $scannedLocal?->format('H:i:s'),
            'method' => (string) $this->method,
            'distanceMeters' => $this->distance_meters !== null ? (int) $this->distance_meters : null,
            'accuracyMeters' => $this->accuracy_meters !== null ? (int) $this->accuracy_meters : null,
            'status' => (string) $this->status,
            'lateMinutes' => (int) ($this->late_minutes ?? 0),
            'notes' => $this->notes,
        ];
    }
}
