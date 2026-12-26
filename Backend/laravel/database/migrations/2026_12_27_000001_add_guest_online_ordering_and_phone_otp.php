<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shops', function (Blueprint $table): void {
            if (! Schema::hasColumn('shops', 'allow_online_order')) {
                $table->boolean('allow_online_order')->default(false)->after('telegram_daily_enabled');
            }
            if (! Schema::hasColumn('shops', 'require_phone_otp')) {
                $table->boolean('require_phone_otp')->default(false)->after('allow_online_order');
            }
            if (! Schema::hasColumn('shops', 'otp_channel')) {
                $table->enum('otp_channel', ['none', 'sms', 'telegram'])->default('none')->after('require_phone_otp');
            }
        });

        if (! Schema::hasTable('order_otps')) {
            Schema::create('order_otps', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->string('phone', 40)->index();
                $table->string('channel', 20)->default('none');
                $table->string('code_hash');
                $table->timestamp('expires_at');
                $table->unsignedTinyInteger('attempts')->default(0);
                $table->timestamp('verified_at')->nullable();
                $table->string('verification_token', 128)->nullable()->unique();
                $table->timestamp('used_at')->nullable();
                $table->string('request_ip', 64)->nullable();
                $table->timestamps();

                $table->index(['shop_id', 'phone', 'expires_at']);
            });
        }

        // Note: CafeOrder Eloquent model maps to the `orders` table in this schema.
        Schema::table('orders', function (Blueprint $table): void {
            if (! Schema::hasColumn('orders', 'source')) {
                $table->string('source', 20)->default('pos')->nullable()->after('order_type');
            }
            if (! Schema::hasColumn('orders', 'fulfillment_type')) {
                $table->string('fulfillment_type', 20)->nullable()->after('source');
            }
            if (! Schema::hasColumn('orders', 'customer_notes')) {
                $table->text('customer_notes')->nullable()->after('customer_phone');
            }
            if (! Schema::hasColumn('orders', 'delivery_address')) {
                $table->string('delivery_address', 500)->nullable()->after('customer_notes');
            }
            if (! Schema::hasColumn('orders', 'latitude')) {
                $table->decimal('latitude', 10, 7)->nullable()->after('delivery_address');
            }
            if (! Schema::hasColumn('orders', 'longitude')) {
                $table->decimal('longitude', 10, 7)->nullable()->after('latitude');
            }
            if (! Schema::hasColumn('orders', 'phone_verified_at')) {
                $table->timestamp('phone_verified_at')->nullable()->after('longitude');
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table): void {
            $columns = array_filter([
                'source',
                'fulfillment_type',
                'customer_notes',
                'delivery_address',
                'latitude',
                'longitude',
                'phone_verified_at',
            ], fn (string $col): bool => Schema::hasColumn('orders', $col));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });

        Schema::dropIfExists('order_otps');

        Schema::table('shops', function (Blueprint $table): void {
            $columns = array_filter([
                'allow_online_order',
                'require_phone_otp',
                'otp_channel',
            ], fn (string $col): bool => Schema::hasColumn('shops', $col));
            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
