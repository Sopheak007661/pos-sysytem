<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('activity_logs')) {
            Schema::create('activity_logs', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('actor_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('role', 32)->nullable();
                $table->string('action', 64)->index();
                $table->string('target_type', 64)->nullable();
                $table->string('target_id', 80)->nullable();
                $table->json('metadata')->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->timestamp('created_at')->useCurrent()->index();
                $table->index(['target_type', 'target_id']);
            });
        }

        if (! Schema::hasColumn('users', 'deleted_at')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->softDeletes();
            });
        }

        Schema::table('orders', function (Blueprint $table): void {
            if (! Schema::hasColumn('orders', 'tax_rate')) {
                $table->decimal('tax_rate', 5, 2)->nullable()->after('subtotal');
            }
            if (! Schema::hasColumn('orders', 'voided_at')) {
                $table->timestamp('voided_at')->nullable()->after('status');
            }
            if (! Schema::hasColumn('orders', 'voided_by')) {
                $table->foreignId('voided_by')->nullable()->after('voided_at')->constrained('users')->nullOnDelete();
            }
            if (! Schema::hasColumn('orders', 'void_reason')) {
                $table->string('void_reason', 255)->nullable()->after('voided_by');
            }
            if (! Schema::hasColumn('orders', 'deleted_at')) {
                $table->softDeletes();
            }
        });

        Schema::table('shifts', function (Blueprint $table): void {
            if (! Schema::hasColumn('shifts', 'cash_total')) {
                $table->decimal('cash_total', 10, 2)->default(0)->after('sales_total');
            }
            if (! Schema::hasColumn('shifts', 'card_total')) {
                $table->decimal('card_total', 10, 2)->default(0)->after('cash_total');
            }
            if (! Schema::hasColumn('shifts', 'qr_total')) {
                $table->decimal('qr_total', 10, 2)->default(0)->after('card_total');
            }
            if (! Schema::hasColumn('shifts', 'void_count')) {
                $table->unsignedInteger('void_count')->default(0)->after('qr_total');
            }
            if (! Schema::hasColumn('shifts', 'void_total')) {
                $table->decimal('void_total', 10, 2)->default(0)->after('void_count');
            }
            if (! Schema::hasColumn('shifts', 'deleted_at')) {
                $table->softDeletes();
            }
        });

        if (! Schema::hasColumn('loyalty_visits', 'client_request_id')) {
            Schema::table('loyalty_visits', function (Blueprint $table): void {
                $table->string('client_request_id', 80)->nullable()->unique()->after('order_id');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('loyalty_visits', 'client_request_id')) {
            Schema::table('loyalty_visits', function (Blueprint $table): void {
                $table->dropUnique(['client_request_id']);
                $table->dropColumn('client_request_id');
            });
        }

        Schema::table('shifts', function (Blueprint $table): void {
            $drops = array_values(array_filter(
                ['cash_total', 'card_total', 'qr_total', 'void_count', 'void_total'],
                fn (string $col): bool => Schema::hasColumn('shifts', $col),
            ));
            if ($drops !== []) {
                $table->dropColumn($drops);
            }
            if (Schema::hasColumn('shifts', 'deleted_at')) {
                $table->dropSoftDeletes();
            }
        });

        Schema::table('orders', function (Blueprint $table): void {
            if (Schema::hasColumn('orders', 'voided_by')) {
                $table->dropConstrainedForeignId('voided_by');
            }
            $drops = array_values(array_filter(
                ['tax_rate', 'voided_at', 'void_reason'],
                fn (string $col): bool => Schema::hasColumn('orders', $col),
            ));
            if ($drops !== []) {
                $table->dropColumn($drops);
            }
            if (Schema::hasColumn('orders', 'deleted_at')) {
                $table->dropSoftDeletes();
            }
        });

        if (Schema::hasColumn('users', 'deleted_at')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->dropSoftDeletes();
            });
        }

        Schema::dropIfExists('activity_logs');
    }
};
