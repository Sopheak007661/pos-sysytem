<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Create shops table
        if (! Schema::hasTable('shops')) {
            Schema::create('shops', function (Blueprint $table): void {
                $table->id();
                $table->string('slug', 80)->unique();
                $table->string('name', 120);
                $table->text('logo_url')->nullable();
                $table->enum('plan', ['starter', 'pro'])->default('starter');
                $table->enum('status', ['active', 'suspended', 'expired'])->default('active');
                $table->timestamp('expires_at')->nullable();
                $table->string('telegram_chat_id', 80)->nullable();
                $table->boolean('telegram_daily_enabled')->default(false);
                $table->json('khqr_config')->nullable();
                $table->decimal('tax_rate', 5, 2)->default(10.00);
                $table->decimal('exchange_rate', 10, 2)->default(4000.00);
                $table->timestamps();
            });
        }

        // 2. Create telegram_report_logs table
        if (! Schema::hasTable('telegram_report_logs')) {
            Schema::create('telegram_report_logs', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->date('report_date');
                $table->enum('status', ['sent', 'failed']);
                $table->text('error')->nullable();
                $table->json('payload_summary')->nullable();
                $table->timestamp('sent_at')->nullable();
                $table->timestamps();
                $table->index(['shop_id', 'report_date']);
            });
        }

        // 3. Create slides table (Starter & Pro promo banner CRUD)
        if (! Schema::hasTable('slides')) {
            Schema::create('slides', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('title', 120);
                $table->string('subtitle', 200)->nullable();
                $table->text('image_url')->nullable();
                $table->text('link_url')->nullable();
                $table->integer('sort_order')->default(0);
                $table->boolean('active')->default(true);
                $table->timestamps();
                $table->index('shop_id');
            });
        }

        // 4. Create stock_items table (Pro stock alerts)
        if (! Schema::hasTable('stock_items')) {
            Schema::create('stock_items', function (Blueprint $table): void {
                $table->string('id')->primary();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('product_id')->nullable();
                $table->string('name', 120);
                $table->string('unit', 32)->default('pcs');
                $table->decimal('quantity', 10, 2)->default(0);
                $table->decimal('low_stock_threshold', 10, 2)->default(5);
                $table->boolean('active')->default(true);
                $table->timestamps();
                $table->index('shop_id');
            });
        }

        // 5. Ensure Shop #1 exists (preserving current tax/exchange settings)
        $defaultTaxRate = 10.00;
        $defaultExchangeRate = 4000.00;
        if (Schema::hasTable('settings')) {
            $savedTax = DB::table('settings')->where('key', 'taxRate')->value('value');
            $savedRate = DB::table('settings')->where('key', 'exchangeRate')->value('value');
            if (is_numeric($savedTax)) {
                $defaultTaxRate = round(max(0, min(100, (float) $savedTax)), 2);
            }
            if (is_numeric($savedRate)) {
                $defaultExchangeRate = round(max(0.01, min(1000000, (float) $savedRate)), 2);
            }
        }

        $defaultShopId = DB::table('shops')->where('slug', 'goodday-cafe')->value('id');
        if (! $defaultShopId) {
            $defaultShopId = DB::table('shops')->insertGetId([
                'slug' => 'goodday-cafe',
                'name' => 'Goodday Cafe',
                'logo_url' => null,
                'plan' => 'pro',
                'status' => 'active',
                'expires_at' => null,
                'telegram_chat_id' => null,
                'telegram_daily_enabled' => false,
                'khqr_config' => null,
                'tax_rate' => $defaultTaxRate,
                'exchange_rate' => $defaultExchangeRate,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        // 6. Add nullable shop_id to users
        if (Schema::hasTable('users') && ! Schema::hasColumn('users', 'shop_id')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->foreignId('shop_id')->nullable()->after('role')->constrained('shops')->nullOnDelete();
                $table->index('shop_id');
            });
        }

        // 7. Add shop_id to tenant tables & backfill existing records to Shop #1
        $requiredTenantTables = [
            'categories',
            'products',
            'shifts',
            'orders',
            'promotions',
            'loyalty_rules',
            'loyalty_cards',
            'loyalty_visits',
            'loyalty_rewards',
        ];

        foreach ($requiredTenantTables as $tableName) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            if (! Schema::hasColumn($tableName, 'shop_id')) {
                Schema::table($tableName, function (Blueprint $table): void {
                    $table->unsignedBigInteger('shop_id')->nullable()->index();
                });
            }

            DB::table($tableName)->whereNull('shop_id')->update(['shop_id' => $defaultShopId]);

            try {
                Schema::table($tableName, function (Blueprint $table) use ($tableName): void {
                    if (DB::getDriverName() !== 'sqlite') {
                        $table->unsignedBigInteger('shop_id')->nullable(false)->change();
                    }
                    $table->foreign('shop_id', "fk_{$tableName}_shop_id")
                        ->references('id')
                        ->on('shops')
                        ->cascadeOnDelete();
                });
            } catch (Throwable) {
                // Foreign key may already exist on re-run
            }
        }

        // Allow categories with the same name across different shops
        if (Schema::hasTable('categories')) {
            try {
                Schema::table('categories', function (Blueprint $table): void {
                    $table->dropUnique('categories_name_unique');
                });
            } catch (Throwable) {
                // Ignore if already dropped
            }
            try {
                Schema::table('categories', function (Blueprint $table): void {
                    $table->unique(['shop_id', 'name'], 'categories_shop_id_name_unique');
                });
            } catch (Throwable) {
                // Ignore if already exists
            }
        }

        // Add Pro Table QR & KHQR verification columns to orders
        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table): void {
                if (! Schema::hasColumn('orders', 'table_code')) {
                    $table->string('table_code', 32)->nullable()->after('order_type');
                }
                if (! Schema::hasColumn('orders', 'khqr_reference')) {
                    $table->string('khqr_reference', 120)->nullable()->after('payment_method');
                }
                if (! Schema::hasColumn('orders', 'payment_verified_at')) {
                    $table->timestamp('payment_verified_at')->nullable()->after('khqr_reference');
                }
            });
        }

        // Add nullable shop_id to activity_logs (super_admin platform logs keep shop_id = null)
        if (Schema::hasTable('activity_logs') && ! Schema::hasColumn('activity_logs', 'shop_id')) {
            Schema::table('activity_logs', function (Blueprint $table): void {
                $table->unsignedBigInteger('shop_id')->nullable()->after('id')->index();
            });
            DB::table('activity_logs')->whereNull('shop_id')->update(['shop_id' => $defaultShopId]);
        }

        // 8. Promote configured Super Admin account (keeping its existing password) & backfill remaining users
        if (Schema::hasTable('users')) {
            $superAdminEmail = strtolower(trim((string) env('SUPER_ADMIN_EMAIL', 'sopheakp175@gmail.com')));
            if ($superAdminEmail !== '') {
                $matched = DB::table('users')
                    ->whereRaw('LOWER(email) = ?', [$superAdminEmail])
                    ->update([
                        'role' => 'super_admin',
                        'shop_id' => null,
                        'active' => true,
                        'updated_at' => now(),
                    ]);

                if ($matched === 0) {
                    // Fallback: keep existing records safe on Shop #1; admin can also promote via MultiTenantSaasSeeder
                }
            }

            DB::table('users')
                ->where('role', '!=', 'super_admin')
                ->whereNull('shop_id')
                ->update(['shop_id' => $defaultShopId]);
        }
    }

    public function down(): void
    {
        $tenantTables = [
            'loyalty_rewards',
            'loyalty_visits',
            'loyalty_cards',
            'loyalty_rules',
            'promotions',
            'orders',
            'shifts',
            'products',
            'categories',
            'activity_logs',
        ];

        foreach ($tenantTables as $tableName) {
            if (! Schema::hasTable($tableName) || ! Schema::hasColumn($tableName, 'shop_id')) {
                continue;
            }
            try {
                Schema::table($tableName, function (Blueprint $table) use ($tableName): void {
                    $table->dropForeign("fk_{$tableName}_shop_id");
                });
            } catch (Throwable) {
                // Ignore
            }
            Schema::table($tableName, function (Blueprint $table): void {
                $table->dropColumn('shop_id');
            });
        }

        if (Schema::hasTable('orders')) {
            Schema::table('orders', function (Blueprint $table): void {
                foreach (['payment_verified_at', 'khqr_reference', 'table_code'] as $column) {
                    if (Schema::hasColumn('orders', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }

        if (Schema::hasTable('users') && Schema::hasColumn('users', 'shop_id')) {
            try {
                Schema::table('users', function (Blueprint $table): void {
                    $table->dropForeign(['shop_id']);
                });
            } catch (Throwable) {
                // Ignore
            }
            Schema::table('users', function (Blueprint $table): void {
                $table->dropColumn('shop_id');
            });
        }

        Schema::dropIfExists('stock_items');
        Schema::dropIfExists('slides');
        Schema::dropIfExists('telegram_report_logs');
        Schema::dropIfExists('shops');
    }
};
