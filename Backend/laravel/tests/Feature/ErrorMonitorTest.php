<?php

namespace Tests\Feature;

use App\Models\Shop;
use App\Models\User;
use App\Services\ErrorMonitorService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Mockery;
use Tests\TestCase;

class ErrorMonitorTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.error_monitor.enabled' => true]);
    }

    private function tokenFor(string $role, ?int $shopId = null): string
    {
        return User::query()->create([
            'name' => ucfirst($role),
            'email' => "{$role}@example.com",
            'password' => 'secret123',
            'role' => $role,
            'shop_id' => $shopId,
            'active' => true,
        ])->createToken('test')->plainTextToken;
    }

    public function test_error_monitor_dashboard_and_actions_are_super_admin_only(): void
    {
        $this->getJson('/api/super-admin/error-monitor/dashboard')->assertUnauthorized();
        $shop = Shop::query()->create([
            'slug' => 'restricted-shop',
            'name' => 'Restricted Shop',
            'plan' => Shop::PLAN_STARTER,
            'status' => Shop::STATUS_ACTIVE,
        ]);
        $this->withToken($this->tokenFor('admin', $shop->id))
            ->getJson('/api/super-admin/error-monitor/dashboard')
            ->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withToken($this->tokenFor('super_admin'))
            ->getJson('/api/super-admin/error-monitor/dashboard')
            ->assertOk()
            ->assertJsonPath('metrics.open_errors', null)
            ->assertJsonPath('metrics.system_health', null)
            ->assertJsonPath('metrics.api_health', null)
            ->assertJsonPath('series.0.total', null);
    }

    public function test_browser_error_endpoint_redacts_secrets_before_persisting(): void
    {
        $this->postJson('/api/error-monitor/browser', [])->assertUnprocessable();
        $this->postJson('/api/error-monitor/browser', [
            'message' => 'TEST frontend error ABCDEFGHIJKL',
            'test' => true,
            'test_code' => 'ABCDEFGHIJKL',
        ])->assertForbidden();

        $this->postJson('/api/error-monitor/browser', [
            'message' => 'password=hunter2 token=abc123 otp=123456 phone=0123456789 and 7654321:abcdefghijklmnopqrstuvwxyzABCDE',
            'file' => 'https://example.test/app.js?token=not-saved',
            'line' => 14,
            'stack' => 'Bearer abc123 password=secret123',
            'page' => 'https://example.test/orders?phone=0123456789&token=secret',
        ])->assertAccepted()->assertJsonPath('recorded', true);

        $error = DB::table('monitored_errors')->first();
        $this->assertNotNull($error);
        $this->assertStringContainsString('[redacted]', $error->message);
        $this->assertStringContainsString('[redacted bot token]', $error->message);
        $this->assertStringNotContainsString('hunter2', $error->message);
        $this->assertStringNotContainsString('abc123', $error->message);
        $this->assertStringNotContainsString('0123456789', $error->message);
        $this->assertStringNotContainsString('123456', $error->message);
        $this->assertStringNotContainsString('Bearer abc123', $error->stack_trace);
        $this->assertStringNotContainsString('token=', $error->page);
        $this->assertSame('/app.js', $error->file);
    }

    public function test_only_super_admin_can_mark_browser_error_as_a_test(): void
    {
        $this->withToken($this->tokenFor('super_admin'))
            ->postJson('/api/error-monitor/browser', [
                'message' => 'TEST frontend error ABCDEFGHIJKL',
                'test' => true,
                'test_code' => 'ABCDEFGHIJKL',
            ])
            ->assertAccepted();

        $this->assertDatabaseHas('monitored_errors', [
            'source' => 'frontend',
            'is_test' => true,
            'fixture_batch_key' => 'interactive',
        ]);
    }

    public function test_public_browser_error_endpoint_is_rate_limited(): void
    {
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $this->postJson('/api/error-monitor/browser', ['message' => 'Rate limited browser error'])
                ->assertAccepted();
        }

        $this->postJson('/api/error-monitor/browser', ['message' => 'Rate limited browser error'])
            ->assertTooManyRequests();
        $this->assertSame(10, DB::table('monitored_errors')->value('occurrence_count'));
    }

    public function test_error_list_paginates_twenty_by_default_and_sorts_ties_by_id(): void
    {
        $service = app(ErrorMonitorService::class);
        for ($index = 0; $index < 25; $index++) {
            $service->record([
                'source' => $index % 2 === 0 ? 'backend' : 'frontend',
                'exception_class' => 'PaginationError',
                'message' => "pagination error {$index}",
                'file' => 'app.js',
                'line' => $index + 1,
            ]);
        }

        $token = $this->tokenFor('super_admin');
        $firstPage = $this->withToken($token)->getJson('/api/super-admin/error-monitor/errors')
            ->assertOk()
            ->assertJsonPath('per_page', 20)
            ->assertJsonPath('total', 25)
            ->assertJsonPath('current_page', 1)
            ->json();
        $this->assertCount(20, $firstPage['data']);
        $this->assertGreaterThan($firstPage['data'][19]['id'], $firstPage['data'][0]['id']);

        $secondPage = $this->withToken($token)->getJson('/api/super-admin/error-monitor/errors?page=2&per_page=20')
            ->assertOk()
            ->assertJsonPath('current_page', 2)
            ->json();
        $this->assertCount(5, $secondPage['data']);
        $this->assertEmpty(array_intersect(
            array_column($firstPage['data'], 'id'),
            array_column($secondPage['data'], 'id'),
        ));
        $this->withToken($token)->getJson('/api/super-admin/error-monitor/errors?per_page=30')->assertUnprocessable();
    }

    public function test_dashboard_totals_are_based_on_recorded_error_and_health_samples(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-31 18:00:00', 'UTC'));
        try {
            $service = app(ErrorMonitorService::class);
            $error = [
                'source' => 'backend',
                'exception_class' => 'TotalsError',
                'message' => 'A repeated backend failure',
                'file' => 'app/Example.php',
                'line' => 10,
            ];
            $service->record($error);
            $service->record($error);
            $service->record([...$error, 'source' => 'frontend', 'message' => 'A frontend failure']);
            $historicalError = [...$error, 'message' => 'An older group with recent activity'];
            $historicalDate = Carbon::parse('2026-12-20 12:00:00', 'UTC');
            for ($index = 0; $index < 10; $index++) {
                $service->record($historicalError, $historicalDate);
            }
            $service->record($historicalError);
            $service->recordHealthChecks([
                ['service' => 'Laravel API', 'status' => 'up'],
                ['service' => 'Queue worker', 'status' => 'down'],
            ]);

            $response = $this->withToken($this->tokenFor('super_admin'))
                ->getJson('/api/super-admin/error-monitor/dashboard?period=7')
                ->assertOk();

            $response->assertJsonPath('metrics.errors_per_day', 0.6)
                ->assertJsonPath('metrics.backend_errors', 3)
                ->assertJsonPath('metrics.frontend_errors', 1)
                ->assertJsonPath('metrics.system_health', 50)
                ->assertJsonPath('metrics.api_health', 100)
                ->assertJsonPath('series.6.total', 4)
                ->assertJsonPath('series.6.open', 3)
                ->assertJsonPath('series.6.date', '2027-01-01');
            $this->assertSame('Asia/Phnom_Penh', $response->json('timezone'));
            $this->assertSame(3, (int) DB::table('error_monitor_daily_counts')->where('source', 'backend')->where('day', '2027-01-01')->sum('occurrence_count'));
            $this->assertSame(10, (int) DB::table('error_monitor_daily_counts')->where('source', 'backend')->where('day', '2026-12-20')->sum('occurrence_count'));
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_daily_open_and_fixed_trends_survive_reopening_a_fixed_error(): void
    {
        Carbon::setTestNow(Carbon::parse('2027-01-01 02:00:00', 'UTC'));
        try {
            $record = app(ErrorMonitorService::class)->record([
                'source' => 'backend',
                'exception_class' => 'LifecycleError',
                'message' => 'An error that is fixed and returns',
                'file' => 'app/Lifecycle.php',
                'line' => 12,
            ]);
            $token = $this->tokenFor('super_admin');

            $this->withToken($token)->patchJson("/api/super-admin/error-monitor/errors/{$record['id']}/fixed")->assertOk();
            app(ErrorMonitorService::class)->record([
                'source' => 'backend',
                'exception_class' => 'LifecycleError',
                'message' => 'An error that is fixed and returns',
                'file' => 'app/Lifecycle.php',
                'line' => 12,
            ]);

            $response = $this->withToken($token)->getJson('/api/super-admin/error-monitor/dashboard?period=7')->assertOk();
            $response->assertJsonPath('metrics.open_errors', 1)
                ->assertJsonPath('metrics.fixed_errors', 1)
                ->assertJsonPath('series.6.open', 1)
                ->assertJsonPath('series.6.fixed', 1)
                ->assertJsonPath('series.6.total', 2);
            $this->assertSame(2, (int) DB::table('error_monitor_daily_counts')->where('source', 'backend')->value('new_error_count'));
            $this->assertSame(1, (int) DB::table('error_monitor_daily_counts')->where('source', 'backend')->value('fixed_error_count'));
        } finally {
            Carbon::setTestNow();
        }
    }

    public function test_super_admin_backend_test_button_uses_the_exception_reporting_path(): void
    {
        $response = $this->withToken($this->tokenFor('super_admin'))
            ->postJson('/api/super-admin/error-monitor/test/backend');
        $response->assertServerError();

        $this->assertDatabaseHas('monitored_errors', [
            'source' => 'backend',
            'is_test' => true,
        ]);
        $this->assertStringStartsWith('TEST backend error ', DB::table('monitored_errors')->value('message'));
        $this->assertSame(1, DB::table('monitored_errors')->count());
    }

    public function test_demo_commands_refuse_to_run_in_production(): void
    {
        $this->app->detectEnvironment(fn () => 'production');
        $this->artisan('error-monitor:seed-demo')->assertExitCode(1);
        $this->artisan('error-monitor:clear-demo')->assertExitCode(1);
        $this->assertSame(0, DB::table('monitored_errors')->count());
    }

    public function test_demo_commands_create_and_remove_only_the_marked_ninety_five_records(): void
    {
        $this->app->detectEnvironment(fn () => 'local');
        app(ErrorMonitorService::class)->record([
            'source' => 'backend',
            'exception_class' => 'RealError',
            'message' => 'Preserve this real error.',
            'file' => 'app/Real.php',
            'line' => 1,
        ]);

        $this->artisan('error-monitor:seed-demo')->assertExitCode(0);
        $this->assertSame(96, DB::table('monitored_errors')->count());
        $this->assertSame(95, DB::table('monitored_errors')->where('fixture_batch_key', 'demo')->count());
        $this->assertSame(30, DB::table('error_monitor_daily_counts')->where('fixture_batch_key', 'demo')->select('day')->distinct()->count('day'));

        $this->artisan('error-monitor:clear-demo')->assertExitCode(0);
        $this->assertSame(1, DB::table('monitored_errors')->count());
        $this->assertSame('Preserve this real error.', DB::table('monitored_errors')->value('message'));
        $this->assertSame(0, DB::table('error_monitor_daily_counts')->where('fixture_batch_key', 'demo')->count());
    }

    public function test_monitor_can_be_disabled_without_accepting_browser_errors(): void
    {
        config(['services.error_monitor.enabled' => false]);
        $this->getJson('/api/error-monitor/config')->assertOk()->assertJsonPath('enabled', false);
        $this->postJson('/api/error-monitor/browser', ['message' => 'disabled'])->assertNotFound();
    }

    public function test_browser_error_ingestion_failure_does_not_break_the_app(): void
    {
        $mock = Mockery::mock(ErrorMonitorService::class);
        $mock->shouldReceive('enabled')->andReturn(true);
        $mock->shouldReceive('captureBrowserError')->once()->andThrow(new \RuntimeException('simulated monitor storage failure'));
        $this->app->instance(ErrorMonitorService::class, $mock);

        $this->postJson('/api/error-monitor/browser', ['message' => 'ordinary app error'])
            ->assertAccepted()
            ->assertJsonPath('recorded', false);
    }

    public function test_backend_monitor_failure_does_not_replace_the_original_application_error(): void
    {
        $mock = Mockery::mock(ErrorMonitorService::class);
        $mock->shouldReceive('enabled')->once()->andReturn(true);
        $mock->shouldReceive('captureThrowable')->once()->andThrow(new \RuntimeException('simulated monitor database failure'));
        $this->app->instance(ErrorMonitorService::class, $mock);

        $this->withToken($this->tokenFor('super_admin'))
            ->postJson('/api/super-admin/error-monitor/test/backend')
            ->assertServerError();
        $this->assertSame(0, DB::table('monitored_errors')->count());
    }

    public function test_exception_reporting_sends_only_one_sanitized_telegram_alert_for_a_group(): void
    {
        $this->app->detectEnvironment(fn () => 'production');
        config([
            'services.telegram.error_alert_bot_token' => 'fake-bot-token',
            'services.telegram.error_alert_chat_id' => 'fake-chat-id',
        ]);
        RateLimiter::clear('error-monitor-telegram-alerts');
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => true])]);
        Route::get('/test/error-monitor-alert', static function () {
            throw new \RuntimeException('Grouped alert phone=0123456789');
        });

        $this->get('/test/error-monitor-alert')->assertServerError();
        $this->get('/test/error-monitor-alert')->assertServerError();

        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => str_contains($request['text'], '[redacted]'));
        $this->assertSame(1, DB::table('monitored_errors')->count());
        $this->assertSame(2, DB::table('monitored_errors')->value('occurrence_count'));
    }
}
