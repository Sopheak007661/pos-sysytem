<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->string('barcode', 13)->nullable()->unique();
        });

        DB::table('products')->select('id')->orderBy('id')->each(function (object $product): void {
            do {
                $digits = (string) random_int(100000000000, 999999999999);
                $sum = 0;
                foreach (str_split($digits) as $index => $digit) {
                    $sum += (int) $digit * ($index % 2 === 0 ? 1 : 3);
                }
                $barcode = $digits.(string) ((10 - ($sum % 10)) % 10);
            } while (DB::table('products')->where('barcode', $barcode)->exists());

            DB::table('products')->where('id', $product->id)->update(['barcode' => $barcode]);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->dropUnique(['barcode']);
            $table->dropColumn('barcode');
        });
    }
};
