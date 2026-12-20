<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SystemHealthControllerTest extends TestCase
{
    use RefreshDatabase;

    private function adminToken(): string
    {
        return User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ])->createToken('test')->plainTextToken;
    }

    public function test_admin_can_save_bot_settings_with_a_report_interval(): void
    {
        $this->withToken($this->adminToken())
            ->putJson('/api/admin/system-health/bot', [
                'token' => '123456:bot-token',
                'chat_id' => '999',
                'report_interval_minutes' => 60,
            ])
            ->assertOk()
            ->assertJsonPath('bot.configured', true)
            ->assertJsonPath('bot.chat_id', '999')
            ->assertJsonPath('report_interval_minutes', 60);

        $this->assertSame('60', DB::table('settings')->where('key', 'monitor_report_interval_minutes')->value('value'));
        $this->assertSame('123456:bot-token', Crypt::decryptString(DB::table('settings')->where('key', 'monitor_bot_token')->value('value')));
    }

    public function test_saving_bot_settings_without_an_interval_preserves_the_saved_interval(): void
    {
        DB::table('settings')->insert(['key' => 'monitor_report_interval_minutes', 'value' => '60']);

        $this->withToken($this->adminToken())
            ->putJson('/api/admin/system-health/bot', [
                'chat_id' => '999',
            ])
            ->assertOk()
            ->assertJsonPath('report_interval_minutes', 60);

        $this->assertSame('60', DB::table('settings')->where('key', 'monitor_report_interval_minutes')->value('value'));
    }

    public function test_report_interval_must_be_between_one_minute_and_one_day(): void
    {
        $token = $this->adminToken();

        foreach ([0, 1441] as $interval) {
            $this->withToken($token)
                ->putJson('/api/admin/system-health/bot', [
                    'chat_id' => '999',
                    'report_interval_minutes' => $interval,
                ])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('report_interval_minutes');
        }
    }

    public function test_cashier_cannot_save_bot_settings(): void
    {
        $cashier = User::query()->create([
            'name' => 'Cafe Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);

        $this->withToken($cashier->createToken('test')->plainTextToken)
            ->putJson('/api/admin/system-health/bot', [
                'chat_id' => '999',
                'report_interval_minutes' => 60,
            ])
            ->assertForbidden();
    }

    public function test_monitor_config_returns_the_saved_report_interval_to_authorized_monitors(): void
    {
        config(['services.monitor.ingest_token' => 'monitor-secret']);
        DB::table('settings')->insert([
            ['key' => 'monitor_bot_chat_id', 'value' => '999'],
            ['key' => 'monitor_report_interval_minutes', 'value' => '60'],
        ]);

        $this->getJson('/api/monitor/config')->assertUnauthorized();

        $this->withToken('monitor-secret')
            ->getJson('/api/monitor/config')
            ->assertOk()
            ->assertJsonPath('chat_id', '999')
            ->assertJsonPath('report_interval_ms', 3_600_000);
    }

    public function test_monitor_config_falls_back_to_two_hours_when_no_interval_is_saved(): void
    {
        config(['services.monitor.ingest_token' => 'monitor-secret']);

        $this->withToken('monitor-secret')
            ->getJson('/api/monitor/config')
            ->assertOk()
            ->assertJsonPath('report_interval_ms', 7_200_000);
    }

    public function test_admin_snapshot_includes_the_report_interval(): void
    {
        DB::table('settings')->insert(['key' => 'monitor_report_interval_minutes', 'value' => '60']);

        $this->withToken($this->adminToken())
            ->getJson('/api/admin/system-health')
            ->assertOk()
            ->assertJsonPath('report_interval_minutes', 60)
            ->assertJsonStructure(['services', 'events', 'bot' => ['configured', 'chat_id']]);
    }

    public function test_authorized_monitor_ingest_records_latest_status_and_logs_a_status_change_event(): void
    {
        config(['services.monitor.ingest_token' => 'monitor-secret']);
        $payload = ['services' => [
            ['service' => 'Laravel API', 'status' => 'up', 'http_status' => 200, 'latency_ms' => 42, 'detail' => 'HTTP 200', 'checked_at' => '2026-12-17T06:00:00Z'],
            ['service' => 'React web app', 'status' => 'down', 'http_status' => 503, 'latency_ms' => null, 'detail' => 'HTTP 503', 'checked_at' => '2026-12-17T06:00:00Z'],
        ]];

        $this->postJson('/api/monitor/health', $payload)->assertUnauthorized();

        $this->withToken('monitor-secret')
            ->postJson('/api/monitor/health', $payload)
            ->assertOk()
            ->assertJsonPath('recorded', true);

        $this->assertSame('up', DB::table('system_health_latest')->where('service', 'Laravel API')->value('status'));
        $this->assertSame('down', DB::table('system_health_latest')->where('service', 'React web app')->value('status'));
        $this->assertSame(2, DB::table('system_health_events')->count());

        $this->withToken('monitor-secret')
            ->postJson('/api/monitor/health', $payload)
            ->assertOk();

        $this->assertSame(2, DB::table('system_health_events')->count());

        $payload['services'][1]['status'] = 'up';
        $this->withToken('monitor-secret')
            ->postJson('/api/monitor/health', $payload)
            ->assertOk();

        $this->assertSame(3, DB::table('system_health_events')->count());
        $this->assertDatabaseHas('system_health_events', ['service' => 'React web app', 'status' => 'up']);
    }
}
