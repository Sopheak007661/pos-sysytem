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
                if (! Schema::hasColumn('shops', 'allow_staff_management')) {
                    $table->boolean('allow_staff_management')->default(false)->after('allow_finance_module');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('shops') && Schema::hasColumn('shops', 'allow_staff_management')) {
            Schema::table('shops', function (Blueprint $table): void {
                $table->dropColumn('allow_staff_management');
            });
        }
    }
};
