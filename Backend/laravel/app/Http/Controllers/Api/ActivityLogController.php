<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ActivityLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ActivityLogController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can view activity logs.');

        $filters = $request->validate([
            'action' => ['nullable', 'string', 'max:64'],
            'actor_id' => ['nullable', 'integer', 'min:1'],
            'date' => ['nullable', 'date_format:Y-m-d'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        $logs = ActivityLog::query()
            ->with('actor:id,name,email,role')
            ->when(filled($filters['action'] ?? null), fn ($query) => $query->where('action', $filters['action']))
            ->when(filled($filters['actor_id'] ?? null), fn ($query) => $query->where('actor_id', (int) $filters['actor_id']))
            ->when(filled($filters['date'] ?? null), fn ($query) => $query->whereDate('created_at', $filters['date']))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(25);

        return response()->json($logs->through(fn (ActivityLog $log): array => [
            'id' => $log->id,
            'actorId' => $log->actor_id,
            'actorName' => $log->actor?->name,
            'role' => $log->role,
            'action' => $log->action,
            'targetType' => $log->target_type,
            'targetId' => $log->target_id,
            'metadata' => $log->metadata,
            'ipAddress' => $log->ip_address,
            'createdAt' => $log->created_at?->toIso8601String(),
        ]));
    }
}
