<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('invoice')->unique();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('shift_id')->nullable();
            $table->foreign('shift_id')->references('id')->on('shifts')->nullOnDelete();
            $table->string('customer_name')->default('');
            $table->string('customer_phone')->default('');
            $table->string('cashier_name');
            $table->string('payment_method');
            $table->string('order_type')->default('counter');
            $table->string('status')->default('Complete');
            $table->decimal('subtotal', 10, 2);
            $table->decimal('tax', 10, 2);
            $table->decimal('total', 10, 2);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
