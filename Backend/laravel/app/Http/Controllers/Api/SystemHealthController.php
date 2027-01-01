<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Services\ErrorMonitorService;
use App\Models\Shop;
use App\Services\TelegramMessenger;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class SystemHealthController extends Controller
{
    private function admin(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only an admin can access system monitoring.');
    }

    public function ingest(Request $request): JsonResponse
    {
        abort_unless(hash_equals((string) config('services.monitor.ingest_token'), (string) $request->bearerToken()) && config('services.monitor.ingest_token'), 401);
        $data = $request->validate(['services' => ['required', 'array', 'min:1', 'max:10'], 'services.*.service' => ['required', 'string', 'max:100'], 'services.*.status' => ['required', 'in:up,down,unknown'], 'services.*.http_status' => ['nullable', 'integer', 'between:100,599'], 'services.*.latency_ms' => ['nullable', 'integer', 'min:0', 'max:3600000'], 'services.*.detail' => ['nullable', 'string', 'max:500'], 'services.*.checked_at' => ['required', 'date']]);
        foreach ($data['services'] as $item) {
            $checkedAt = Carbon::parse($item['checked_at'])->toDateTimeString();
            $old = DB::table('system_health_latest')->where('service', $item['service'])->value('status');
            DB::table('system_health_latest')->upsert(
                [[...$item, 'checked_at' => $checkedAt, 'created_at' => now(), 'updated_at' => now()]],
                ['service'],
                ['status', 'http_status', 'latency_ms', 'detail', 'checked_at', 'updated_at'],
            );
            if ($old !== $item['status']) {
                DB::table('system_health_events')->insert([
                    'service' => $item['service'],
                    'status' => $item['status'],
                    'http_status' => $item['http_status'] ?? null,
                    'latency_ms' => $item['latency_ms'] ?? null,
                    'detail' => $item['detail'] ?? null,
                    'occurred_at' => $checkedAt,
                ]);
            }
        }
        try {
            app(ErrorMonitorService::class)->recordHealthChecks($data['services']);
        } catch (Throwable $exception) {
            Log::warning('Error monitor could not record system health samples.', [
                'exception' => $exception::class,
            ]);
        }

        return response()->json(['recorded' => true]);
    }

    public function monitorConfig(Request $request, TelegramMessenger $telegram): JsonResponse
    {
        abort_unless(hash_equals((string) config('services.monitor.ingest_token'), (string) $request->bearerToken()) && config('services.monitor.ingest_token'), 401);
        [$token, $chat] = $this->botCredentials();

        return response()->json([
            'bot_token' => $token,
            'order_bot_token' => $telegram->botToken() ?: $token,
            'chat_id' => $chat,
            'report_interval_ms' => $this->reportIntervalMs(),
        ]);
    }

    public function orderByInvoice(Request $request, string $invoice): JsonResponse
    {
        abort_unless(hash_equals((string) config('services.monitor.ingest_token'), (string) $request->bearerToken()) && config('services.monitor.ingest_token'), 401);
        $clean = preg_replace('/[^A-Za-z0-9_-]/', '', trim($invoice)) ?? '';
        abort_if($clean === '', 404, 'Order not found.');

        $normalized = strtoupper(str_replace('-', '', $clean));
        $shopSlug = trim((string) $request->query('shop', ''));
        $shopIdHeader = trim((string) $request->header('X-Shop-Id', ''));
        $scopedShopId = null;

        if ($shopSlug !== '') {
            $scopedShopId = Shop::query()->where('slug', $shopSlug)->value('id');
            abort_if(! $scopedShopId, 404, 'Order not found.');
        } elseif ($shopIdHeader !== '' && ctype_digit($shopIdHeader)) {
            $scopedShopId = (int) $shopIdHeader;
        }

        $matches = CafeOrder::withoutShopScope()
            ->with('items')
            ->when($scopedShopId !== null, fn ($query) => $query->where('shop_id', $scopedShopId))
            ->where(function ($query) use ($clean, $normalized): void {
                $query->whereRaw('UPPER(invoice) = ?', [strtoupper($clean)])
                    ->orWhereRaw("REPLACE(UPPER(invoice), '-', '') = ?", [$normalized]);
            })
            ->limit(2)
            ->get();

        // Prevent cross-shop PII leakage if an unscoped invoice lookup is ambiguous.
        abort_if($matches->count() > 1, 409, 'Multiple orders matched this invoice. Specify a shop slug.');
        $order = $matches->first();

        abort_unless($order, 404, 'Order not found.');

        return response()->json([
            'id' => $order->id,
            'invoice' => $order->invoice,
            'createdAt' => $order->created_at?->toIso8601String(),
            'customerName' => $order->customer_name,
            'customerPhone' => $order->customer_phone,
            'paymentMethod' => $order->payment_method,
            'orderType' => $order->order_type,
            'status' => $order->status,
            'subtotal' => (float) $order->subtotal,
            'tax' => (float) $order->tax,
            'total' => (float) $order->total,
            'items' => $order->items->map(fn ($item) => [
                'name' => $item->name,
                'quantity' => (int) $item->quantity,
                'price' => (float) $item->price,
            ])->values(),
        ]);
    }

    public function snapshot(Request $request): JsonResponse
    {
        $this->admin($request);

        return response()->json(['services' => DB::table('system_health_latest')->orderBy('service')->get(), 'events' => DB::table('system_health_events')->latest('occurred_at')->limit(50)->get(), 'bot' => $this->botStatus(), 'report_interval_minutes' => (int) round($this->reportIntervalMs() / 60000)]);
    }

    public function report(Request $request): JsonResponse
    {
        $this->admin($request);
        $range = $request->validate(['from' => ['required', 'date'], 'to' => ['required', 'date', 'after_or_equal:from']]);
        $events = DB::table('system_health_events')->whereBetween('occurred_at', [$range['from'], $range['to'].' 23:59:59'])->orderBy('occurred_at')->get();

        return response()->json(['from' => $range['from'], 'to' => $range['to'], 'events' => $events, 'counts' => $events->groupBy('service')->map(fn ($rows) => ['changes' => $rows->count(), 'outages' => $rows->where('status', 'down')->count()])]);
    }

    public function saveBot(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role === 'super_admin', 403, 'Telegram bot settings are managed by Super Admin.');
        $data = $request->validate(['token' => ['nullable', 'string', 'max:200'], 'chat_id' => ['required', 'string', 'max:100'], 'report_interval_minutes' => ['sometimes', 'integer', 'min:1', 'max:1440']]);
        if (trim((string) ($data['token'] ?? '')) !== '') {
            DB::table('settings')->updateOrInsert(['key' => 'monitor_bot_token'], ['value' => Crypt::encryptString(trim($data['token']))]);
        }
        DB::table('settings')->updateOrInsert(['key' => 'monitor_bot_chat_id'], ['value' => trim($data['chat_id'])]);
        if (array_key_exists('report_interval_minutes', $data)) {
            DB::table('settings')->updateOrInsert(['key' => 'monitor_report_interval_minutes'], ['value' => (string) $data['report_interval_minutes']]);
        }

        return response()->json(['bot' => $this->botStatus(), 'report_interval_minutes' => (int) round($this->reportIntervalMs() / 60000)]);
    }

    public function testBot(Request $request): JsonResponse
    {
        $this->admin($request);
        [$token, $chat] = $this->botCredentials();
        abort_unless($token && $chat, 422, 'Save Telegram bot credentials first.');
        $lang = \App\Services\TelegramDailyReportService::resolveLanguage($request);
        $text = $lang === 'km'
            ? 'សាកល្បងការត្រួតពិនិត្យប្រព័ន្ធ Goodday៖ ការតភ្ជាប់បូតដំណើរការល្អ។'
            : 'Goodday system monitoring test: bot connection is working.';
        try {
            $response = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", ['chat_id' => $chat, 'text' => $text]);
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram.'], 502);
        }
        if (! $response->successful() || ! $response->json('ok')) {
            return response()->json(['message' => 'Telegram rejected the test message. Check the bot token and chat ID.'], 422);
        }

        return response()->json(['sent' => true]);
    }

    public function testAlert(Request $request): JsonResponse
    {
        $this->admin($request);
        [$token, $chat] = $this->botCredentials();
        abort_unless($token && $chat, 422, 'Save Telegram bot credentials first.');
        $lang = \App\Services\TelegramDailyReportService::resolveLanguage($request);
        $downText = $lang === 'km'
            ? "🧪 សារសាកល្បង — សាកល្បងប្រព័ន្ធមានបញ្ហា\nនេះគ្រាន់តែជាការសាកល្បងប៉ុណ្ណោះ សេវាកម្ម Goodday មិនមានការផ្លាស់ប្តូរទេ។"
            : "🧪 TEST ALERT — Simulated website outage\nThis is a test; no real Goodday services were changed.";
        $recoveryText = $lang === 'km'
            ? "🧪 សារសាកល្បងស្ដារឡើងវិញ — ប្រព័ន្ធដំណើរការធម្មតាវិញ\nនេះគ្រាន់តែជាការសាកល្បងប៉ុណ្ណោះ សេវាកម្មពិតមិនមានការផ្លាស់ប្តូរទេ។"
            : "🧪 TEST RECOVERY — Simulated website outage\nThis was a test; real services remain unchanged.";

        try {
            $downMessage = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                'chat_id' => $chat,
                'text' => $downText,
            ]);
            if (! $downMessage->successful() || ! $downMessage->json('ok')) {
                return response()->json(['message' => 'Telegram rejected the simulated alert.'], 502);
            }

            $recoveryMessage = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                'chat_id' => $chat,
                'text' => $recoveryText,
            ]);
            if (! $recoveryMessage->successful() || ! $recoveryMessage->json('ok')) {
                return response()->json(['message' => 'The test alert was sent, but Telegram rejected the recovery message.'], 502);
            }
        } catch (ConnectionException) {
            return response()->json(['message' => 'Could not connect to Telegram to send the simulated alert.'], 502);
        }

        $recoveredAt = now();
        DB::table('system_health_events')->insert([
            ['service' => 'TEST: simulated website outage', 'status' => 'down', 'http_status' => 503, 'latency_ms' => null, 'detail' => 'Simulated test outage; real services were not changed.', 'occurred_at' => $recoveredAt->copy()->subMinute()],
            ['service' => 'TEST: simulated website outage', 'status' => 'up', 'http_status' => 200, 'latency_ms' => 0, 'detail' => 'Simulated test recovery; real services were not changed.', 'occurred_at' => $recoveredAt],
        ]);

        return response()->json(['sent' => true, 'eventsRecorded' => 2]);
    }

    private function botCredentials(): array
    {
        $token = DB::table('settings')->where('key', 'monitor_bot_token')->value('value');
        try {
            $token = $token ? Crypt::decryptString($token) : null;
        } catch (\Throwable) {
            $token = null;
        }

        return [$token, DB::table('settings')->where('key', 'monitor_bot_chat_id')->value('value')];
    }

    private function botStatus(): array
    {
        [, $chat] = $this->botCredentials();

        return ['configured' => (bool) $chat, 'chat_id' => $chat];
    }

    private function reportIntervalMs(): int
    {
        $minutes = (int) DB::table('settings')->where('key', 'monitor_report_interval_minutes')->value('value');

        return ($minutes >= 1 && $minutes <= 1440 ? $minutes : 120) * 60000;
    }
}
