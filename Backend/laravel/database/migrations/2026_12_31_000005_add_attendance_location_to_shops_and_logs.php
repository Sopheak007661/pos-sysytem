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
                if (! Schema::hasColumn('shops', 'attendance_location_required')) {
                    $table->boolean('attendance_location_required')->default(false)->after('allow_staff_management');
                }
                if (! Schema::hasColumn('shops', 'attendance_lat')) {
                    $table->decimal('attendance_lat', 10, 7)->nullable()->after('attendance_location_required');
                }
                if (! Schema::hasColumn('shops', 'attendance_lng')) {
                    $table->decimal('attendance_lng', 10, 7)->nullable()->after('attendance_lat');
                }
                if (! Schema::hasColumn('shops', 'attendance_radius_meters')) {
                    $table->unsignedInteger('attendance_radius_meters')->default(100)->after('attendance_lng');
                }
                if (! Schema::hasColumn('shops', 'attendance_location_label')) {
                    $table->string('attendance_location_label', 120)->nullable()->after('attendance_radius_meters');
                }
            });
        }

        if (Schema::hasTable('staff_attendance_logs')) {
            Schema::table('staff_attendance_logs', function (Blueprint $table): void {
                if (! Schema::hasColumn('staff_attendance_logs', 'scan_lat')) {
                    $table->decimal('scan_lat', 10, 7)->nullable()->after('method');
                }
                if (! Schema::hasColumn('staff_attendance_logs', 'scan_lng')) {
                    $table->decimal('scan_lng', 10, 7)->nullable()->after('scan_lat');
                }
                if (! Schema::hasColumn('staff_attendance_logs', 'distance_meters')) {
                    $table->unsignedInteger('distance_meters')->nullable()->after('scan_lng');
                }
                if (! Schema::hasColumn('staff_attendance_logs', 'accuracy_meters')) {
                    $table->unsignedInteger('accuracy_meters')->nullable()->after('distance_meters');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('staff_attendance_logs')) {
            Schema::table('staff_attendance_logs', function (Blueprint $table): void {
                $cols = array_values(array_filter(
                    ['scan_lat', 'scan_lng', 'distance_meters', 'accuracy_meters'],
                    fn (string $col): bool => Schema::hasColumn('staff_attendance_logs', $col)
                ));
                if ($cols !== []) {
                    $table->dropColumn($cols);
                }
            });
        }

        if (Schema::hasTable('shops')) {
            Schema::table('shops', function (Blueprint $table): void {
                $cols = array_values(array_filter(
                    [
                        'attendance_location_required',
                        'attendance_lat',
                        'attendance_lng',
                        'attendance_radius_meters',
                        'attendance_location_label',
                    ],
                    fn (string $col): bool => Schema::hasColumn('shops', $col)
                ));
                if ($cols !== []) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
