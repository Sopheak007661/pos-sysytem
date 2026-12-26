<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('reports:send-telegram-daily')
    ->dailyAt('22:00')
    ->timezone('Asia/Phnom_Penh')
    ->withoutOverlapping();
