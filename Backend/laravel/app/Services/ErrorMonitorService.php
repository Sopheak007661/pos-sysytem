<?php

namespace App\Services;

use App\Models\Shop;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Throwable;

class ErrorMonitorService
{
    private const SECRET_PATTERN = '/\b(access[_ -]?token|api[_ -]?key|secret|password|passwd|token|otp(?:\s+code)?|phone|chat[_ -]?id)\b\s*(?::|=|\bis\b)?\s*["\']?[^,\s;"\']+/i';

    public function enabled(): bool
    {
        return (bool) config('services.error_monitor.enabled');
    }

    public function captureThrowable(Throwable $exception, Request $request, bool $isTest = false): ?array
    {
        $user = $request->user('sanctum') ?? $request->user();
        $shopId = $user?->shop_id;
        if ($shopId === null && $user?->role === 'super_admin' && ctype_digit((string) $request->header('X-Shop-Id'))) {
            $shopId = (int) $request->header('X-Shop-Id');
        }
        if ($shopId === null) {
            $slug = $request->route('slug');
            if (is_string($slug) && $slug !== '') {
                $shopId = Shop::query()->where('slug', $slug)->value('id');
            }
        }

        return $this->record([
            'source' => 'backend',
            'exception_class' => $exception::class,
            'message' => $exception->getMessage(),
            'file' => $exception->getFile(),
            'line' => $exception->getLine(),
            'stack_trace' => $exception->getTraceAsString(),
            'page' => $request->path(),
            'shop_id' => $shopId,
            'user_id' => $user?->id,
            'role' => $user?->role,
            'is_test' => $isTest || str_starts_with($exception->getMessage(), 'TEST '),
        ]);
    }

    public function captureBrowserError(Request $request): ?array
    {
        $user = $request->user('sanctum') ?? $request->user();
        $data = $request->validate([
            'message' => ['required', 'string', 'max:1000'],
            'file' => ['nullable', 'string', 'max:1000'],
            'line' => ['nullable', 'integer', 'min:0', 'max:4294967295'],
            'stack' => ['nullable', 'string', 'max:16000'],
            'page' => ['nullable', 'string', 'max:500'],
            'test' => ['sometimes', 'boolean'],
            'test_code' => ['required_if:test,true', 'nullable', 'regex:/^[A-Z]{6,24}$/'],
        ]);
        abort_unless(! ($data['test'] ?? false) || $user?->role === 'super_admin', 403, 'Only a Super Admin can record a test browser error.');

        $page = parse_url((string) ($data['page'] ?? ''), PHP_URL_PATH);
        $file = parse_url((string) ($data['file'] ?? ''), PHP_URL_PATH);
        $shopId = $user?->shop_id;
        if ($shopId === null && $user?->role === 'super_admin' && ctype_digit((string) $request->header('X-Shop-Id'))) {
            $shopId = (int) $request->header('X-Shop-Id');
        }
        if ($shopId === null && is_string($page) && preg_match('~^/(?:m|menu-hub)/([a-z0-9-]+)~i', $page, $matches)) {
            $shopId = Shop::query()->where('slug', strtolower($matches[1]))->value('id');
        }

        return $this->record([
            'source' => 'frontend',
            'exception_class' => 'BrowserError',
            'message' => $data['message'],
            'file' => is_string($file) ? $file : null,
            'line' => $data['line'] ?? null,
            'stack_trace' => $data['stack'] ?? null,
            'page' => is_string($page) ? $page : null,
            'shop_id' => $shopId,
            'user_id' => $user?->id,
            'role' => $user?->role,
            'is_test' => (bool) ($data['test'] ?? false),
            'fixture_batch_key' => ($data['test'] ?? false) ? 'interactive' : '',
        ]);
    }

    public function record(array $data, ?Carbon $occurredAt = null, string $fixtureBatchKey = ''): ?array
    {
        if (! $this->enabled()) {
            return null;
        }

        $now = $occurredAt ?? now();
        $source = in_array($data['source'] ?? null, ['backend', 'frontend'], true) ? $data['source'] : 'backend';
        $message = self::redact((string) ($data['message'] ?? 'Unknown error'));
        $file = self::redact((string) ($data['file'] ?? ''));
        $stack = self::redact((string) ($data['stack_trace'] ?? ''));
        $page = self::redact((string) ($data['page'] ?? ''));
        $shopId = isset($data['shop_id']) ? (int) $data['shop_id'] : null;
        $isTest = (bool) ($data['is_test'] ?? false);
        $fixtureBatchKey = Str::limit((string) ($data['fixture_batch_key'] ?? $fixtureBatchKey), 40, '');
        $fingerprint = hash('sha256', implode('|', [
            $source,
            $data['exception_class'] ?? '',
            $message,
            $file,
            (string) ($data['line'] ?? ''),
            (string) ($shopId ?? ''),
        ]));

        try {
            $result = DB::transaction(function () use ($data, $now, $source, $message, $file, $stack, $page, $shopId, $isTest, $fixtureBatchKey, $fingerprint): array {
                $error = DB::table('monitored_errors')->where('fingerprint', $fingerprint)->lockForUpdate()->first();
                $isNew = $error === null;
                $reopened = $error !== null && $error->status === 'fixed';
                $common = [
                    'source' => $source,
                    'exception_class' => Str::limit((string) ($data['exception_class'] ?? ''), 255, ''),
                    'message' => Str::limit($message, 1000, ''),
                    'file' => $file !== '' ? Str::limit($file, 1000, '') : null,
                    'line' => isset($data['line']) ? max(0, (int) $data['line']) : null,
                    'stack_trace' => $stack !== '' ? Str::limit($stack, 16000, '') : null,
                    'page' => $page !== '' ? Str::limit($page, 500, '') : null,
                    'shop_id' => $shopId,
                    'user_id' => isset($data['user_id']) ? (int) $data['user_id'] : null,
                    'role' => isset($data['role']) ? Str::limit((string) $data['role'], 40, '') : null,
                    'is_test' => $isTest,
                    'fixture_batch_key' => $fixtureBatchKey,
                    'last_seen_at' => $now,
                    'updated_at' => $now,
                ];

                if ($isNew) {
                    try {
                        $id = DB::table('monitored_errors')->insertGetId([
                            ...$common,
                            'fingerprint' => $fingerprint,
                            'status' => 'open',
                            'occurrence_count' => 1,
                            'first_seen_at' => $now,
                            'created_at' => $now,
                        ]);
                    } catch (QueryException $exception) {
                        if (! $this->isUniqueConflict($exception)) {
                            throw $exception;
                        }
                        $error = DB::table('monitored_errors')->where('fingerprint', $fingerprint)->lockForUpdate()->first();
                        $isNew = false;
                        $id = (int) $error->id;
                    }
                } else {
                    $id = (int) $error->id;
                }

                if (! $isNew) {
                    DB::table('monitored_errors')->where('id', $id)->update([
                        ...$common,
                        'status' => 'open',
                        'fixed_at' => null,
                        'occurrence_count' => DB::raw('occurrence_count + 1'),
                    ]);
                }
                $isNewOrReopened = $isNew || $reopened;

                $daily = [
                    'day' => $now->copy()->setTimezone(config('services.error_monitor.timezone', 'Asia/Phnom_Penh'))->toDateString(),
                    'source' => $source,
                    'fixture_batch_key' => $fixtureBatchKey,
                ];
                DB::table('error_monitor_daily_counts')->upsert(
                    [[
                        ...$daily,
                        'occurrence_count' => 1,
                        'new_error_count' => $isNewOrReopened ? 1 : 0,
                        'fixed_error_count' => 0,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]],
                    ['day', 'source', 'fixture_batch_key'],
                    [
                        'occurrence_count' => DB::raw('occurrence_count + 1'),
                        'new_error_count' => DB::raw('new_error_count + '.($isNewOrReopened ? 1 : 0)),
                        'updated_at' => $now,
                    ],
                );

                $lastAlerted = $error?->last_alerted_at ? Carbon::parse($error->last_alerted_at) : null;
                $shouldAlert = ! $isTest && ($isNew || $reopened || ! $lastAlerted || $lastAlerted->lt($now->copy()->subMinutes((int) config('services.error_monitor.alert_cooldown_minutes', 60))));
                if ($shouldAlert) {
                    DB::table('monitored_errors')->where('id', $id)->update(['last_alerted_at' => $now]);
                }

                return ['id' => $id, 'is_new' => $isNew, 'reopened' => $reopened, 'should_alert' => $shouldAlert, 'message' => $message, 'source' => $source, 'is_test' => $isTest];
            });

            if ($result['should_alert']) {
                $this->sendAlert($result);
            }

            return $result;
        } catch (Throwable $exception) {
            Log::warning('Error monitor could not record an error.', ['exception' => $exception::class]);
            throw $exception;
        }
    }

    public function recordHealthChecks(array $services, ?Carbon $occurredAt = null): void
    {
        if (! $this->enabled()) {
            return;
        }

        $now = $occurredAt ?? now();
        $day = $now->copy()->setTimezone(config('services.error_monitor.timezone', 'Asia/Phnom_Penh'))->toDateString();
        $bySource = ['system_health' => ['healthy' => 0, 'total' => 0], 'api_health' => ['healthy' => 0, 'total' => 0]];
        foreach ($services as $service) {
            $source = str_contains(mb_strtolower((string) ($service['service'] ?? '')), 'api') ? 'api_health' : 'system_health';
            $bySource['system_health']['total']++;
            $bySource['system_health']['healthy'] += ($service['status'] ?? '') === 'up' ? 1 : 0;
            if ($source === 'api_health') {
                $bySource[$source]['total']++;
                $bySource[$source]['healthy'] += ($service['status'] ?? '') === 'up' ? 1 : 0;
            }
        }

        foreach ($bySource as $source => $counts) {
            if ($counts['total'] === 0) {
                continue;
            }
            DB::table('error_monitor_daily_counts')->upsert(
                [[
                    'day' => $day,
                    'source' => $source,
                    'fixture_batch_key' => '',
                    'occurrence_count' => 0,
                    'new_error_count' => 0,
                    'healthy_count' => $counts['healthy'],
                    'sample_count' => $counts['total'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]],
                ['day', 'source', 'fixture_batch_key'],
                [
                    'healthy_count' => DB::raw('healthy_count + '.$counts['healthy']),
                    'sample_count' => DB::raw('sample_count + '.$counts['total']),
                    'updated_at' => $now,
                ],
            );
        }
    }

    public function markFixed(int $id): bool
    {
        return DB::transaction(function () use ($id): bool {
            $error = DB::table('monitored_errors')->where('id', $id)->where('status', 'open')->lockForUpdate()->first();
            if ($error === null) {
                return false;
            }

            $now = now();
            DB::table('monitored_errors')->where('id', $id)->update([
                'status' => 'fixed',
                'fixed_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('error_monitor_daily_counts')->upsert(
                [[
                    'day' => $now->copy()->setTimezone(config('services.error_monitor.timezone', 'Asia/Phnom_Penh'))->toDateString(),
                    'source' => $error->source,
                    'fixture_batch_key' => $error->fixture_batch_key,
                    'occurrence_count' => 0,
                    'new_error_count' => 0,
                    'fixed_error_count' => 1,
                    'healthy_count' => 0,
                    'sample_count' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]],
                ['day', 'source', 'fixture_batch_key'],
                [
                    'fixed_error_count' => DB::raw('fixed_error_count + 1'),
                    'updated_at' => $now,
                ],
            );

            return true;
        });
    }

    public static function redact(string $value): string
    {
        $value = preg_replace(self::SECRET_PATTERN, '$1 [redacted]', $value) ?? '';
        $value = preg_replace('/\bbearer\s+[A-Za-z0-9._~+\/-]+/i', 'Bearer [redacted]', $value) ?? '';
        $value = preg_replace('/\botp(?:\s+code)?\s*(?:is|:|=)?\s*#?\d{4,8}\b/i', 'otp [redacted]', $value) ?? '';
        $value = preg_replace('/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/', '[redacted bot token]', $value) ?? '';
        $value = preg_replace('/(?<!\d)\+?\d[\d\s().-]{7,}\d(?!\d)/', '[redacted phone]', $value) ?? '';

        return $value;
    }

    private function sendAlert(array $error): void
    {
        $token = (string) config('services.telegram.error_alert_bot_token', '');
        $chatId = (string) config('services.telegram.error_alert_chat_id', '');
        if ($token === '' || $chatId === '' || ! app()->environment('production')) {
            return;
        }

        RateLimiter::attempt('error-monitor-telegram-alerts', 10, function () use ($token, $chatId, $error): void {
            try {
                $label = $error['is_new'] ? 'NEW' : 'RETURNING';
                Http::timeout(3)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                    'chat_id' => $chatId,
                    'text' => mb_substr("POS {$label} {$error['source']} error\n".($error['message'] ?: 'Unknown error'), 0, 900),
                ])->throw();
            } catch (Throwable $exception) {
                Log::warning('Error monitor Telegram alert failed.', ['exception' => $exception::class]);
            }
        }, 60);
    }

    private function isUniqueConflict(QueryException $exception): bool
    {
        return str_contains(strtolower($exception->getMessage()), 'unique')
            || str_contains(strtolower($exception->getMessage()), 'duplicate');
    }
}
