<?php

namespace App\Models;

use App\Models\Concerns\BelongsToShop;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'shop_id',
    'employee_code',
    'full_name',
    'role_title',
    'phone',
    'schedule_start',
    'schedule_end',
    'late_grace_minutes',
    'qr_token',
    'photo_url',
    'active',
    'created_by',
])]
class StaffMember extends Model
{
    use BelongsToShop;

    protected $table = 'staff_members';

    /** @var list<string> */
    protected $hidden = [
        'qr_token',
    ];

    protected function casts(): array
    {
        return [
            'shop_id' => 'integer',
            'late_grace_minutes' => 'integer',
            'active' => 'boolean',
            'created_by' => 'integer',
        ];
    }

    public function attendanceLogs(): HasMany
    {
        return $this->hasMany(StaffAttendanceLog::class, 'staff_member_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public static function generateQrToken(): string
    {
        return bin2hex(random_bytes(20));
    }

    /** @return array<string, mixed> */
    public function toApiArray(bool $includeQrToken = true): array
    {
        $payload = [
            'id' => (int) $this->id,
            'shopId' => (int) $this->shop_id,
            'employeeCode' => (string) $this->employee_code,
            'fullName' => (string) $this->full_name,
            'roleTitle' => (string) ($this->role_title ?: 'Staff'),
            'phone' => $this->phone,
            'scheduleStart' => substr((string) ($this->schedule_start ?: '08:00:00'), 0, 5),
            'scheduleEnd' => substr((string) ($this->schedule_end ?: '17:00:00'), 0, 5),
            'lateGraceMinutes' => (int) ($this->late_grace_minutes ?? 10),
            'photoUrl' => $this->photo_url,
            'active' => (bool) $this->active,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];

        if ($includeQrToken) {
            $payload['qrToken'] = (string) $this->qr_token;
        }

        return $payload;
    }
}
