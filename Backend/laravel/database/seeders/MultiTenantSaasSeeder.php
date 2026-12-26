<?php

namespace Database\Seeders;

use App\Models\Shop;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class MultiTenantSaasSeeder extends Seeder
{
    public function run(): void
    {
        $shop = Shop::query()->firstOrCreate(
            ['slug' => 'goodday-cafe'],
            [
                'name' => 'Goodday Cafe',
                'plan' => Shop::PLAN_PRO,
                'status' => Shop::STATUS_ACTIVE,
                'tax_rate' => 10.00,
                'exchange_rate' => 4000.00,
            ]
        );

        foreach ([
            'categories',
            'products',
            'shifts',
            'orders',
            'promotions',
            'loyalty_rules',
            'loyalty_cards',
            'loyalty_visits',
            'loyalty_rewards',
            'activity_logs',
        ] as $table) {
            if (DB::getSchemaBuilder()->hasTable($table) && DB::getSchemaBuilder()->hasColumn($table, 'shop_id')) {
                DB::table($table)->whereNull('shop_id')->update(['shop_id' => $shop->id]);
            }
        }

        $superAdminEmail = strtolower(trim((string) env('SUPER_ADMIN_EMAIL', 'sopheakp175@gmail.com')));
        if ($superAdminEmail !== '') {
            $owner = User::withTrashed()->whereRaw('LOWER(email) = ?', [$superAdminEmail])->first();
            if ($owner) {
                $owner->forceFill([
                    'role' => 'super_admin',
                    'shop_id' => null,
                    'active' => true,
                    'deleted_at' => null,
                ])->save();
            }
        }

        User::query()
            ->where('role', '!=', 'super_admin')
            ->whereNull('shop_id')
            ->update(['shop_id' => $shop->id]);
    }
}
