<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('system_health_latest', function (Blueprint $table) {
            $table->string('service')->primary();
            $table->string('status', 20);
            $table->unsignedSmallInteger('http_status')->nullable();
            $table->unsignedInteger('latency_ms')->nullable();
            $table->string('detail', 500)->nullable();
            $table->timestamp('checked_at');
            $table->timestamps();
        });
        Schema::create('system_health_events', function (Blueprint $table) {
            $table->id();
            $table->string('service');
            $table->string('status', 20);
            $table->unsignedSmallInteger('http_status')->nullable();
            $table->unsignedInteger('latency_ms')->nullable();
            $table->string('detail', 500)->nullable();
            $table->timestamp('occurred_at')->index();
            $table->index(['service', 'occurred_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('system_health_events');
        Schema::dropIfExists('system_health_latest');
    }
};
