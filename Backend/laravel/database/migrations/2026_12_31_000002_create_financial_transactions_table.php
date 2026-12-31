<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('financial_transactions')) {
            Schema::create('financial_transactions', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->enum('type', ['income', 'spending']);
                $table->string('category', 80);
                $table->string('title', 160);
                $table->decimal('amount', 15, 2);
                $table->enum('currency', ['USD', 'KHR'])->default('USD');
                $table->decimal('amount_usd', 15, 2);
                $table->decimal('exchange_rate_snapshot', 12, 2)->default(4000.00);
                $table->date('transaction_date');
                $table->text('notes')->nullable();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index(['shop_id', 'transaction_date'], 'fin_tx_shop_date_idx');
                $table->index(['shop_id', 'type'], 'fin_tx_shop_type_idx');
                $table->index(['shop_id', 'category'], 'fin_tx_shop_category_idx');
                $table->index(['shop_id', 'currency'], 'fin_tx_shop_currency_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('financial_transactions');
    }
};
