<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('name', 40)->unique();
            $table->text('image')->nullable();
            $table->timestamps();
        });

        $now = now();
        $names = DB::table('products')->distinct()->pluck('category')->filter()->values();
        foreach ($names as $name) {
            DB::table('categories')->insert([
                'id' => (string) \Illuminate\Support\Str::orderedUuid(),
                'name' => $name,
                'image' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('categories');
    }
};
