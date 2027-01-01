<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('monitored_errors', function (Blueprint $table) {
            $table->id();
            $table->string('fingerprint', 64)->unique();
            $table->string('source', 20)->index();
            $table->string('exception_class', 255)->nullable();
            $table->text('message');
            $table->text('file')->nullable();
            $table->unsignedInteger('line')->nullable();
            $table->longText('stack_trace')->nullable();
            $table->string('page', 500)->nullable();
            $table->unsignedBigInteger('shop_id')->nullable()->index();
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->string('role', 40)->nullable();
            $table->string('status', 20)->default('open')->index();
            $table->unsignedInteger('occurrence_count')->default(1);
            $table->boolean('is_test')->default(false)->index();
            $table->string('fixture_batch_key', 40)->default('');
            $table->timestamp('first_seen_at')->index();
            $table->timestamp('last_seen_at')->index();
            $table->timestamp('fixed_at')->nullable();
            $table->timestamp('last_alerted_at')->nullable();
            $table->timestamps();
            $table->index(['source', 'status', 'last_seen_at']);
        });

        Schema::create('error_monitor_daily_counts', function (Blueprint $table) {
            $table->id();
            $table->date('day');
            $table->string('source', 20);
            $table->string('fixture_batch_key', 40)->default('');
            $table->unsignedInteger('occurrence_count')->default(0);
            $table->unsignedInteger('new_error_count')->default(0);
            $table->unsignedInteger('fixed_error_count')->default(0);
            $table->unsignedInteger('healthy_count')->default(0);
            $table->unsignedInteger('sample_count')->default(0);
            $table->timestamps();
            $table->unique(['day', 'source', 'fixture_batch_key'], 'error_monitor_daily_unique');
            $table->index(['source', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('error_monitor_daily_counts');
        Schema::dropIfExists('monitored_errors');
    }
};
