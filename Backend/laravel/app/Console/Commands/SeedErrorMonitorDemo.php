<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class SeedErrorMonitorDemo extends Command
{
    protected $signature = 'error-monitor:seed-demo';

    protected $description = 'Create 95 clearly marked error-monitor demo records for local or staging use.';

    public function handle(): int
    {
        if (! app()->environment(['local', 'staging'])) {
            $this->error('Demo data is allowed only in local or staging environments.');

            return self::FAILURE;
        }

        $shops = DB::table('shops')->pluck('id')->all();
        $timezone = config('services.error_monitor.timezone', 'Asia/Phnom_Penh');
        $now = now();
        $batch = 'demo';

        for ($index = 0; $index < 95; $index++) {
            $date = $now->copy()->setTimezone($timezone)->subDays($index % 30)->setTime(8 + ($index % 12), $index % 60);
            $source = $index % 2 === 0 ? 'backend' : 'frontend';
            $code = Str::upper(Str::random(10));
            $message = "TEST demo error {$code}";
            $shopId = $shops === [] ? null : $shops[$index % count($shops)];
            $fingerprint = hash('sha256', implode('|', [$source, 'DemoError', $message, 'demo/file', (string) ($index + 1), (string) ($shopId ?? '')]));
            DB::table('monitored_errors')->insert([
                'fingerprint' => $fingerprint,
                'source' => $source,
                'exception_class' => 'DemoError',
                'message' => $message,
                'file' => 'demo/file',
                'line' => $index + 1,
                'stack_trace' => 'TEST demo stack trace',
                'page' => '/test/demo',
                'shop_id' => $shopId,
                'status' => $index % 4 === 0 ? 'fixed' : 'open',
                'occurrence_count' => 1 + ($index % 7),
                'is_test' => true,
                'fixture_batch_key' => $batch,
                'first_seen_at' => $date,
                'last_seen_at' => $date,
                'fixed_at' => $index % 4 === 0 ? $date->copy()->addHour() : null,
                'created_at' => $date,
                'updated_at' => $date,
            ]);
            DB::table('error_monitor_daily_counts')->upsert(
                [[
                    'day' => $date->toDateString(),
                    'source' => $source,
                    'fixture_batch_key' => $batch,
                    'occurrence_count' => 1 + ($index % 7),
                    'new_error_count' => 1,
                    'fixed_error_count' => $index % 4 === 0 ? 1 : 0,
                    'healthy_count' => 0,
                    'sample_count' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]],
                ['day', 'source', 'fixture_batch_key'],
                [
                    'occurrence_count' => DB::raw('occurrence_count + '.(1 + ($index % 7))),
                    'new_error_count' => DB::raw('new_error_count + 1'),
                    'fixed_error_count' => DB::raw('fixed_error_count + '.($index % 4 === 0 ? 1 : 0)),
                    'updated_at' => $now,
                ],
            );
        }

        $this->info('Created 95 demo error groups. They are marked TEST and can be removed with error-monitor:clear-demo.');

        return self::SUCCESS;
    }
}
