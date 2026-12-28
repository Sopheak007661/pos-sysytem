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
                if (! Schema::hasColumn('shops', 'customer_bot_token')) {
                    $table->text('customer_bot_token')->nullable();
                }
                if (! Schema::hasColumn('shops', 'customer_bot_username')) {
                    $table->string('customer_bot_username', 64)->nullable();
                }
                if (! Schema::hasColumn('shops', 'customer_bot_enabled')) {
                    $table->boolean('customer_bot_enabled')->default(false);
                }
                if (! Schema::hasColumn('shops', 'customer_bot_admin_chat_id')) {
                    $table->string('customer_bot_admin_chat_id', 80)->nullable();
                }
                if (! Schema::hasColumn('shops', 'customer_bot_webhook_secret')) {
                    $table->text('customer_bot_webhook_secret')->nullable();
                }
            });
        }

        if (! Schema::hasTable('customer_bot_subscribers')) {
            Schema::create('customer_bot_subscribers', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('telegram_chat_id', 40);
                $table->string('telegram_username', 64)->nullable();
                $table->string('first_name', 120)->nullable();
                $table->string('last_name', 120)->nullable();
                $table->string('phone', 40)->nullable();
                $table->string('phone_normalized', 40)->nullable();
                $table->string('source', 24)->default('start');
                $table->timestamp('admin_alerted_at')->nullable();
                $table->timestamp('joined_at')->useCurrent();
                $table->timestamp('last_seen_at')->nullable();
                $table->timestamps();

                $table->unique(['shop_id', 'telegram_chat_id'], 'customer_bot_sub_shop_chat_unique');
                $table->index(['shop_id', 'phone_normalized'], 'customer_bot_sub_shop_phone_idx');
                $table->index('shop_id', 'customer_bot_sub_shop_id_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_bot_subscribers');

        if (Schema::hasTable('shops')) {
            Schema::table('shops', function (Blueprint $table): void {
                foreach ([
                    'customer_bot_webhook_secret',
                    'customer_bot_admin_chat_id',
                    'customer_bot_enabled',
                    'customer_bot_username',
                    'customer_bot_token',
                ] as $column) {
                    if (Schema::hasColumn('shops', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
