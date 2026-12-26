<?php

namespace App\Support;

use Carbon\CarbonImmutable;

class CafeTime
{
    /** @return array{CarbonImmutable, CarbonImmutable} */
    public function utcBoundsForDate(?string $date = null): array
    {
        $timezone = config('app.cafe_timezone', 'Asia/Bangkok');
        $localStart = $date === null
            ? CarbonImmutable::now($timezone)->startOfDay()
            : CarbonImmutable::createFromFormat('!Y-m-d', $date, $timezone)->startOfDay();

        return [$localStart->utc(), $localStart->addDay()->utc()];
    }

    /** @return array{CarbonImmutable, CarbonImmutable} */
    public function utcBoundsForDateRange(string $startDate, string $endDate): array
    {
        $timezone = config('app.cafe_timezone', 'Asia/Bangkok');
        if ($startDate > $endDate) {
            [$startDate, $endDate] = [$endDate, $startDate];
        }
        $localStart = CarbonImmutable::createFromFormat('!Y-m-d', $startDate, $timezone)->startOfDay();
        $localEndExclusive = CarbonImmutable::createFromFormat('!Y-m-d', $endDate, $timezone)->startOfDay()->addDay();

        return [$localStart->utc(), $localEndExclusive->utc()];
    }
}
