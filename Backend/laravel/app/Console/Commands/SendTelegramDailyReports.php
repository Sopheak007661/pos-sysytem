<?php

namespace App\Console\Commands;

use App\Models\Shop;
use App\Services\TelegramDailyReportService;
use Illuminate\Console\Command;

class SendTelegramDailyReports extends Command
{
    protected $signature = 'reports:send-telegram-daily {--date= : Optional YYYY-MM-DD date in Asia/Phnom_Penh} {--lang= : Optional report language (km or en)}';

    protected $description = 'Send daily sales summary reports to Telegram for eligible Pro active shops.';

    public function handle(TelegramDailyReportService $service): int
    {
        $date = $this->option('date') ?: now(TelegramDailyReportService::TIMEZONE)->toDateString();
        $lang = TelegramDailyReportService::resolveLanguage(null, is_string($this->option('lang')) ? $this->option('lang') : null);

        $shops = Shop::query()
            ->where('plan', Shop::PLAN_PRO)
            ->where('status', Shop::STATUS_ACTIVE)
            ->where('telegram_daily_enabled', true)
            ->whereNotNull('telegram_chat_id')
            ->where('telegram_chat_id', '!=', '')
            ->get()
            ->filter(fn (Shop $shop): bool => $shop->isAccessible());

        if ($shops->isEmpty()) {
            $this->info('No eligible Pro active shops found for Telegram daily report.');

            return self::SUCCESS;
        }

        $sent = 0;
        $failed = 0;

        foreach ($shops as $shop) {
            $log = $service->sendForShop($shop, $date, null, $lang);
            if ($log->status === 'sent') {
                $sent++;
                $this->line("[SENT] {$shop->slug} ({$shop->name}) [{$lang}]");
            } else {
                $failed++;
                $this->warn("[FAILED] {$shop->slug}: {$log->error}");
            }
        }

        $this->info("Completed Telegram daily reports for {$date} ({$lang}): {$sent} sent, {$failed} failed.");

        return $failed > 0 && $sent === 0 ? self::FAILURE : self::SUCCESS;
    }
}
