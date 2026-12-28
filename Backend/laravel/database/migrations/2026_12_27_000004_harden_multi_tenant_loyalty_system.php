<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('shops') && ! Schema::hasColumn('shops', 'loyalty_enabled')) {
            Schema::table('shops', function (Blueprint $table): void {
                $table->boolean('loyalty_enabled')->default(true);
            });
        }

        if (Schema::hasTable('loyalty_cards')) {
            Schema::table('loyalty_cards', function (Blueprint $table): void {
                if (! Schema::hasColumn('loyalty_cards', 'member_code')) {
                    $table->string('member_code', 40)->nullable()->after('code');
                }
                if (! Schema::hasColumn('loyalty_cards', 'card_qr_token')) {
                    $table->string('card_qr_token', 96)->nullable()->after('member_code');
                }
                if (! Schema::hasColumn('loyalty_cards', 'points_balance')) {
                    $table->integer('points_balance')->default(0)->after('cycle_spend');
                }
                if (! Schema::hasColumn('loyalty_cards', 'card_issued_at')) {
                    $table->timestamp('card_issued_at')->nullable()->after('points_balance');
                }
                if (! Schema::hasColumn('loyalty_cards', 'card_sent_at')) {
                    $table->timestamp('card_sent_at')->nullable()->after('card_issued_at');
                }
                if (! Schema::hasColumn('loyalty_cards', 'card_printed_at')) {
                    $table->timestamp('card_printed_at')->nullable()->after('card_sent_at');
                }
            });

            // Normalize blank strings to NULL so composite UNIQUE indexes ignore unbound records.
            DB::table('loyalty_cards')->where('telegram_chat_id', '')->update(['telegram_chat_id' => null]);

            // Backfill member_code, card_qr_token, and card_issued_at on existing rows.
            $existing = DB::table('loyalty_cards')
                ->select(['id', 'shop_id', 'code', 'member_code', 'card_qr_token', 'card_issued_at', 'total_visits', 'points_balance', 'created_at'])
                ->get();

            foreach ($existing as $row) {
                $updates = [];
                if (empty($row->member_code)) {
                    $updates['member_code'] = $row->code;
                }
                if (empty($row->card_qr_token)) {
                    $updates['card_qr_token'] = 'lc_'.Str::lower(Str::random(32));
                }
                if (empty($row->card_issued_at)) {
                    $updates['card_issued_at'] = $row->created_at ?: now();
                }
                if ((int) $row->points_balance === 0 && (int) $row->total_visits > 0) {
                    $updates['points_balance'] = (int) $row->total_visits;
                }
                if ($updates !== []) {
                    DB::table('loyalty_cards')->where('id', $row->id)->update($updates);
                }
            }

            try {
                Schema::table('loyalty_cards', function (Blueprint $table): void {
                    $table->dropUnique('loyalty_cards_code_unique');
                });
            } catch (Throwable) {
                // Ignore if already dropped or different index name.
            }

            $uniqueIndexes = [
                ['columns' => ['shop_id', 'member_code'], 'name' => 'loyalty_cards_shop_member_code_unique'],
                ['columns' => ['shop_id', 'code'], 'name' => 'loyalty_cards_shop_code_unique'],
                ['columns' => ['shop_id', 'card_qr_token'], 'name' => 'loyalty_cards_shop_qr_token_unique'],
                ['columns' => ['shop_id', 'phone'], 'name' => 'loyalty_cards_shop_phone_unique'],
                ['columns' => ['shop_id', 'telegram_chat_id'], 'name' => 'loyalty_cards_shop_tg_chat_unique'],
            ];

            foreach ($uniqueIndexes as $index) {
                try {
                    Schema::table('loyalty_cards', function (Blueprint $table) use ($index): void {
                        $table->unique($index['columns'], $index['name']);
                    });
                } catch (Throwable) {
                    // Index may already exist on re-run.
                }
            }
        }

        if (! Schema::hasTable('loyalty_transactions')) {
            Schema::create('loyalty_transactions', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->foreignId('loyalty_card_id')->constrained('loyalty_cards')->cascadeOnDelete();
                $table->string('order_id')->nullable()->index();
                $table->string('type', 24);
                $table->integer('points_delta')->default(0);
                $table->decimal('amount', 12, 2)->default(0);
                $table->integer('balance_after')->default(0);
                $table->string('idempotency_key', 120)->nullable();
                $table->string('reference', 120)->nullable();
                $table->string('note', 255)->nullable();
                $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('created_at')->useCurrent();

                $table->index('shop_id', 'loyalty_tx_shop_id_idx');
                $table->index(['shop_id', 'loyalty_card_id', 'created_at'], 'loyalty_tx_shop_card_created_idx');
                $table->unique(['shop_id', 'idempotency_key'], 'loyalty_tx_shop_idem_unique');
            });
        }

        if (! Schema::hasTable('loyalty_telegram_bindings')) {
            Schema::create('loyalty_telegram_bindings', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->foreignId('loyalty_card_id')->constrained('loyalty_cards')->cascadeOnDelete();
                $table->string('token_hash', 64)->unique('loyalty_tg_bind_token_hash_unique');
                $table->string('token_type', 16)->default('bind');
                $table->string('order_id')->nullable()->index();
                $table->string('telegram_chat_id', 40)->nullable();
                $table->string('telegram_username', 64)->nullable();
                $table->string('verified_via', 24)->nullable();
                $table->timestamp('expires_at');
                $table->timestamp('used_at')->nullable();
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index('shop_id', 'loyalty_tg_bind_shop_id_idx');
                $table->index(['shop_id', 'loyalty_card_id', 'token_type'], 'loyalty_tg_bind_shop_card_type_idx');
            });
        }

        if (! Schema::hasTable('loyalty_dispatch_logs')) {
            Schema::create('loyalty_dispatch_logs', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('shop_id')->constrained('shops')->cascadeOnDelete();
                $table->foreignId('loyalty_card_id')->nullable()->constrained('loyalty_cards')->nullOnDelete();
                $table->string('order_id')->nullable()->index();
                $table->string('dispatch_type', 24);
                $table->string('channel', 16);
                $table->string('status', 16);
                $table->string('idempotency_key', 120)->nullable();
                $table->string('error', 255)->nullable();
                $table->json('payload_summary')->nullable();
                $table->foreignId('dispatched_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('dispatched_at')->useCurrent();
                $table->timestamps();

                $table->index('shop_id', 'loyalty_dispatch_shop_id_idx');
                $table->index(['shop_id', 'loyalty_card_id', 'dispatch_type', 'status'], 'loyalty_dispatch_shop_card_type_idx');
                $table->unique(['shop_id', 'idempotency_key'], 'loyalty_dispatch_shop_idem_unique');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('loyalty_dispatch_logs');
        Schema::dropIfExists('loyalty_telegram_bindings');
        Schema::dropIfExists('loyalty_transactions');

        if (Schema::hasTable('loyalty_cards')) {
            foreach ([
                'loyalty_cards_shop_member_code_unique',
                'loyalty_cards_shop_code_unique',
                'loyalty_cards_shop_qr_token_unique',
                'loyalty_cards_shop_phone_unique',
                'loyalty_cards_shop_tg_chat_unique',
            ] as $indexName) {
                try {
                    Schema::table('loyalty_cards', function (Blueprint $table) use ($indexName): void {
                        $table->dropUnique($indexName);
                    });
                } catch (Throwable) {
                    // Ignore
                }
            }

            Schema::table('loyalty_cards', function (Blueprint $table): void {
                foreach (['card_printed_at', 'card_sent_at', 'card_issued_at', 'points_balance', 'card_qr_token', 'member_code'] as $column) {
                    if (Schema::hasColumn('loyalty_cards', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });

            try {
                Schema::table('loyalty_cards', function (Blueprint $table): void {
                    $table->unique('code', 'loyalty_cards_code_unique');
                });
            } catch (Throwable) {
                // Ignore
            }
        }

        if (Schema::hasTable('shops') && Schema::hasColumn('shops', 'loyalty_enabled')) {
            Schema::table('shops', function (Blueprint $table): void {
                $table->dropColumn('loyalty_enabled');
            });
        }
    }
};
