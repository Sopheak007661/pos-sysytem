<?php

namespace App\Services;

use App\Models\ActivityLog;
use App\Models\User;
use App\Support\ShopContext;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Throwable;

class ActivityLogger
{
    /**
     * Record a key audit action without ever crashing the caller's business transaction
     * if logging fails unexpectedly.
     *
     * @param  array<string, mixed>  $metadata
     */
    public static function record(
        string $action,
        ?User $actor = null,
        ?string $targetType = null,
        string|int|null $targetId = null,
        array $metadata = [],
        ?Request $request = null,
        ?int $shopId = null,
    ): void {
        try {
            $resolvedShopId = $shopId
                ?? $actor?->shop_id
                ?? (app()->bound(ShopContext::class) ? app(ShopContext::class)->resolveEffectiveShopId() : null);

            ActivityLog::query()->create([
                'shop_id' => $resolvedShopId,
                'actor_id' => $actor?->id,
                'role' => $actor?->role,
                'action' => mb_substr($action, 0, 64),
                'target_type' => $targetType ? mb_substr($targetType, 0, 64) : null,
                'target_id' => $targetId !== null ? mb_substr((string) $targetId, 0, 80) : null,
                'metadata' => $metadata !== [] ? $metadata : null,
                'ip_address' => $request?->ip(),
                'created_at' => now(),
            ]);
        } catch (Throwable $error) {
            Log::warning('Failed to write activity log entry.', [
                'action' => $action,
                'error' => $error->getMessage(),
            ]);
        }
    }
}
