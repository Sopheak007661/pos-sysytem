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
                if (! Schema::hasColumn('shops', 'telegram_bot_token')) {
                    $table->text('telegram_bot_token')->nullable()->after('telegram_chat_id');
                }
                if (! Schema::hasColumn('shops', 'telegram_bot_username')) {
                    $table->string('telegram_bot_username', 64)->nullable()->after('telegram_bot_token');
                }
                if (! Schema::hasColumn('shops', 'telegram_bot_id')) {
                    $table->string('telegram_bot_id', 64)->nullable()->after('telegram_bot_username');
                }
                if (! Schema::hasColumn('shops', 'telegram_bot_enabled')) {
                    $table->boolean('telegram_bot_enabled')->default(false)->after('telegram_bot_id');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('shops')) {
            Schema::table('shops', function (Blueprint $table): void {
                $columns = [];
                foreach (['telegram_bot_token', 'telegram_bot_username', 'telegram_bot_id', 'telegram_bot_enabled'] as $column) {
                    if (Schema::hasColumn('shops', $column)) {
                        $columns[] = $column;
                    }
                }
                if ($columns !== []) {
                    $table->dropColumn($columns);
                }
            });
        }
    }
};
