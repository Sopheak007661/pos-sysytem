<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Trust Railway's reverse proxy so client IPs (rate limiting) and HTTPS URLs resolve accurately.
        $middleware->trustProxies(at: '*');
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') ? null : '/');
        $middleware->alias([
            'role' => \App\Http\Middleware\EnsureRole::class,
            'shop.active' => \App\Http\Middleware\EnsureShopActive::class,
            'plan' => \App\Http\Middleware\EnsurePlan::class,
            'finance.enabled' => \App\Http\Middleware\EnsureFinanceModuleEnabled::class,
            'staff.enabled' => \App\Http\Middleware\EnsureStaffManagementEnabled::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->report(function (Throwable $e): void {
            if ($e instanceof HttpExceptionInterface && $e->getStatusCode() < 500) {
                return;
            }

            $request = request();
            Log::error('Unhandled application exception', [
                'exception' => $e::class,
                'message' => $e->getMessage(),
                'url' => $request?->fullUrl(),
                'method' => $request?->method(),
                'user_id' => $request?->user()?->id,
                'ip' => $request?->ip(),
            ]);

            $token = config('services.telegram.error_alert_bot_token');
            $chatId = config('services.telegram.error_alert_chat_id');
            if ($token && $chatId && app()->environment('production')) {
                try {
                    Http::timeout(3)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                        'chat_id' => $chatId,
                        'text' => mb_substr(
                            "POS API 500 Error\n{$request?->method()} {$request?->path()}\n" . $e::class . ": {$e->getMessage()}",
                            0,
                            900
                        ),
                    ]);
                } catch (Throwable) {
                    // Never fail the error handler if Telegram is unreachable.
                }
            }
        });
    })->create();
