<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ClearErrorMonitorDemo extends Command
{
    protected $signature = 'error-monitor:clear-demo';

    protected $description = 'Remove only the marked error-monitor demo records in local or staging.';

    public function handle(): int
    {
        if (! app()->environment(['local', 'staging'])) {
            $this->error('Demo data may be removed only in local or staging environments.');

            return self::FAILURE;
        }

        DB::table('monitored_errors')->where('fixture_batch_key', 'demo')->delete();
        DB::table('error_monitor_daily_counts')->where('fixture_batch_key', 'demo')->delete();

        $this->info('Removed marked demo records only.');

        return self::SUCCESS;
    }
}
