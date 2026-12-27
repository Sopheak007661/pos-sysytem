<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('stock_items')) {
            Schema::table('stock_items', function (Blueprint $table): void {
                if (! Schema::hasColumn('stock_items', 'sku')) {
                    $table->string('sku', 64)->nullable()->after('name');
                }
                if (! Schema::hasColumn('stock_items', 'low_stock_alerted_at')) {
                    $table->timestamp('low_stock_alerted_at')->nullable()->after('active');
                }
                if (! Schema::hasColumn('stock_items', 'last_restocked_at')) {
                    $table->timestamp('last_restocked_at')->nullable()->after('low_stock_alerted_at');
                }
            });

            try {
                Schema::table('stock_items', function (Blueprint $table): void {
                    $table->index(['shop_id', 'product_id'], 'stock_items_shop_product_idx');
                });
            } catch (Throwable) {
                // Index may already exist on re-run
            }
        }

        if (! Schema::hasTable('stock_movements')) {
            Schema::create('stock_movements', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('stock_item_id')->nullable()->index();
                $table->string('product_id')->nullable()->index();
                $table->string('product_name', 160);
                $table->string('action', 32); // initial, restock, set, sale, adjustment
                $table->decimal('quantity_change', 12, 2);
                $table->decimal('previous_quantity', 12, 2);
                $table->decimal('new_quantity', 12, 2);
                $table->decimal('threshold_snapshot', 12, 2)->nullable();
                $table->string('note', 255)->nullable();
                $table->string('order_id', 64)->nullable()->index();
                $table->unsignedBigInteger('updated_by_id')->nullable();
                $table->string('updated_by_name', 120)->nullable();
                $table->timestamp('created_at')->nullable();

                $table->index(['shop_id', 'created_at'], 'stock_movements_shop_created_idx');
                $table->foreign('stock_item_id', 'fk_stock_movements_item_id')
                    ->references('id')
                    ->on('stock_items')
                    ->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_movements');

        if (Schema::hasTable('stock_items')) {
            try {
                Schema::table('stock_items', function (Blueprint $table): void {
                    $table->dropIndex('stock_items_shop_product_idx');
                });
            } catch (Throwable) {
                // Ignore
            }
            Schema::table('stock_items', function (Blueprint $table): void {
                foreach (['last_restocked_at', 'low_stock_alerted_at', 'sku'] as $column) {
                    if (Schema::hasColumn('stock_items', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
