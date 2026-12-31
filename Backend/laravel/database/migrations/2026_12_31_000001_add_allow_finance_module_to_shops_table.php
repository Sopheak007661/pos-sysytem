<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('shops')) {
            Schema::table('shops', function (Blueprint $table): void {
                if (! Schema::hasColumn('shops', 'allow_finance_module')) {
                    $table->boolean('allow_finance_module')->default(false)->after('allow_online_order');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('shops') && Schema::hasColumn('shops', 'allow_finance_module')) {
            Schema::table('shops', function (Blueprint $table): void {
                $table->dropColumn('allow_finance_module');
            });
        }
    }
};
