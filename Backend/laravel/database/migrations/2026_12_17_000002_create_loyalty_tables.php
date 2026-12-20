<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('loyalty_rules', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 80);
            $table->unsignedInteger('required_visits')->default(0);
            $table->decimal('required_spend', 10, 2)->default(0);
            $table->string('reward_type', 20);
            $table->decimal('reward_percent', 5, 2)->nullable();
            $table->string('reward_product_id')->nullable();
            $table->foreign('reward_product_id')->references('id')->on('products')->nullOnDelete();
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::create('loyalty_cards', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('name', 80);
            $table->string('phone', 40)->index();
            $table->string('telegram_chat_id', 40)->nullable();
            $table->string('note', 255)->nullable();
            $table->unsignedInteger('total_visits')->default(0);
            $table->decimal('total_spent', 12, 2)->default(0);
            $table->unsignedInteger('cycle_visits')->default(0);
            $table->decimal('cycle_spend', 12, 2)->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('loyalty_visits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('loyalty_card_id')->constrained('loyalty_cards')->cascadeOnDelete();
            $table->string('order_id')->nullable();
            $table->foreign('order_id')->references('id')->on('orders')->nullOnDelete();
            $table->decimal('amount', 12, 2)->default(0);
            $table->string('note', 255)->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('visited_at');
            $table->timestamps();
            $table->index(['loyalty_card_id', 'visited_at']);
        });

        Schema::create('loyalty_rewards', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('loyalty_card_id')->constrained('loyalty_cards')->cascadeOnDelete();
            $table->foreignId('loyalty_rule_id')->nullable()->constrained('loyalty_rules')->nullOnDelete();
            $table->string('title', 120);
            $table->string('type', 20);
            $table->decimal('percent', 5, 2)->nullable();
            $table->string('reward_product_id')->nullable();
            $table->foreign('reward_product_id')->references('id')->on('products')->nullOnDelete();
            $table->string('source', 20)->default('rule');
            $table->string('status', 20)->default('available');
            $table->timestamp('issued_at');
            $table->timestamp('used_at')->nullable();
            $table->string('order_id')->nullable();
            $table->timestamp('notified_at')->nullable();
            $table->string('notify_error', 255)->nullable();
            $table->timestamps();
            $table->index(['loyalty_card_id', 'status']);
        });

        Schema::table('orders', function (Blueprint $table): void {
            $table->foreignId('loyalty_card_id')->nullable()->after('shift_id')->constrained('loyalty_cards')->nullOnDelete();
            $table->foreignId('loyalty_reward_id')->nullable()->after('loyalty_card_id')->constrained('loyalty_rewards')->nullOnDelete();
            $table->decimal('loyalty_discount', 10, 2)->default(0)->after('loyalty_reward_id');
            $table->string('loyalty_reward_label', 120)->nullable()->after('loyalty_discount');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('loyalty_reward_id');
            $table->dropConstrainedForeignId('loyalty_card_id');
            $table->dropColumn(['loyalty_discount', 'loyalty_reward_label']);
        });
        Schema::dropIfExists('loyalty_rewards');
        Schema::dropIfExists('loyalty_visits');
        Schema::dropIfExists('loyalty_cards');
        Schema::dropIfExists('loyalty_rules');
    }
};
