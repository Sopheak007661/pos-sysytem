<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table): void {
            $table->decimal('original_price', 10, 2)->nullable();
            $table->string('promotion_name', 80)->nullable();
            $table->decimal('discount_percent', 5, 2)->nullable();
        });

        DB::table('order_items')->whereNull('original_price')->update([
            'original_price' => DB::raw('price'),
        ]);
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table): void {
            $table->dropColumn(['original_price', 'promotion_name', 'discount_percent']);
        });
    }
};
