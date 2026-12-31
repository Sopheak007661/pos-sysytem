<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('staff_members')) {
            Schema::create('staff_members', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('employee_code', 32);
                $table->string('full_name', 120);
                $table->string('role_title', 80)->default('Staff');
                $table->string('phone', 40)->nullable();
                $table->time('schedule_start')->default('08:00:00');
                $table->time('schedule_end')->default('17:00:00');
                $table->unsignedSmallInteger('late_grace_minutes')->default(10);
                $table->string('qr_token', 64)->unique();
                $table->string('photo_url', 500)->nullable();
                $table->boolean('active')->default(true);
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->unique(['shop_id', 'employee_code'], 'staff_members_shop_code_unique');
                $table->index(['shop_id', 'active'], 'staff_members_shop_active_idx');
            });
        }

        if (! Schema::hasTable('staff_attendance_logs')) {
            Schema::create('staff_attendance_logs', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->foreignId('staff_member_id')->constrained('staff_members')->cascadeOnDelete();
                $table->date('attendance_date');
                $table->string('action', 20); // check_in | check_out
                $table->timestamp('scanned_at');
                $table->string('method', 20)->default('camera'); // camera | upload | manual
                $table->string('status', 20)->default('on_time'); // on_time | late | early_leave | completed
                $table->unsignedInteger('late_minutes')->default(0);
                $table->string('notes', 255)->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->string('user_agent', 255)->nullable();
                $table->timestamps();

                $table->index(['shop_id', 'attendance_date'], 'staff_att_shop_date_idx');
                $table->index(['staff_member_id', 'attendance_date'], 'staff_att_member_date_idx');
                $table->index(['shop_id', 'scanned_at'], 'staff_att_shop_scanned_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('staff_attendance_logs');
        Schema::dropIfExists('staff_members');
    }
};
