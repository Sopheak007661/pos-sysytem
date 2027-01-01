<?php

use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CategoryController;
use App\Http\Controllers\Api\CustomerMenuBotController;
use App\Http\Controllers\Api\ErrorMonitorController;
use App\Http\Controllers\Api\FinancialTransactionController;
use App\Http\Controllers\Api\KhqrWebhookController;
use App\Http\Controllers\Api\LoyaltyCampaignController;
use App\Http\Controllers\Api\LoyaltyCardController;
use App\Http\Controllers\Api\LoyaltyDashboardController;
use App\Http\Controllers\Api\LoyaltyRewardController;
use App\Http\Controllers\Api\LoyaltyRuleController;
use App\Http\Controllers\Api\LoyaltyTelegramController;
use App\Http\Controllers\Api\LoyaltyVisitController;
use App\Http\Controllers\Api\OrderOtpController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\PromotionController;
use App\Http\Controllers\Api\RecordExportController;
use App\Http\Controllers\Api\SlideController;
use App\Http\Controllers\Api\StaffManagementController;
use App\Http\Controllers\Api\StockItemController;
use App\Http\Controllers\Api\SuperAdminController;
use App\Http\Controllers\Api\SystemHealthController;
use App\Http\Middleware\EnsureAccountIsActive;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');
Route::get('/error-monitor/config', [ErrorMonitorController::class, 'clientConfig'])->middleware('throttle:60,1');
Route::post('/error-monitor/browser', [ErrorMonitorController::class, 'browserError'])->middleware('throttle:10,1');
Route::post('/monitor/health', [SystemHealthController::class, 'ingest'])->middleware('throttle:120,1');
Route::get('/monitor/config', [SystemHealthController::class, 'monitorConfig'])->middleware('throttle:30,1');
Route::get('/monitor/orders/{invoice}', [SystemHealthController::class, 'orderByInvoice'])->middleware('throttle:60,1');
Route::get('/health', function () {
    try {
        DB::select('SELECT 1');

        return response()->json([
            'status' => 'ok',
            'app' => config('app.name'),
            'db' => 'connected',
            'timestamp' => now()->toIso8601String(),
        ])->header('Cache-Control', 'no-store, private');
    } catch (Throwable) {
        return response()->json([
            'status' => 'error',
            'app' => config('app.name'),
            'db' => 'disconnected',
            'timestamp' => now()->toIso8601String(),
        ], 503)->header('Cache-Control', 'no-store, private');
    }
});

// Public App Branding & PWA Manifest (dynamic logo & name set by Super Admin)
Route::get('/app-branding', [SuperAdminController::class, 'publicBranding']);
Route::get('/manifest.webmanifest', [SuperAdminController::class, 'manifest']);
Route::get('/app-icon/{variant}', [SuperAdminController::class, 'appIcon'])
    ->where('variant', 'favicon\.png|180\.png|192\.png|512\.png|maskable-512\.png');

// Public Digital Menu (legacy single-shop + multi-tenant slug routes)
Route::get('/menu', [PosController::class, 'menu']);
Route::get('/m/{slug}', [PosController::class, 'publicMenuBySlug'])->middleware('throttle:120,1');
Route::post('/m/{slug}/otp/send', [OrderOtpController::class, 'send'])->middleware('throttle:5,1');
Route::post('/m/{slug}/otp/verify', [OrderOtpController::class, 'verify'])->middleware('throttle:10,1');
Route::post('/m/{slug}/orders', [PosController::class, 'publicOrderBySlug'])->middleware('throttle:30,1');
Route::get('/m/{slug}/orders/{invoice}/status', [PosController::class, 'publicOrderStatusBySlug'])->middleware('throttle:60,1');

// Pro-gated KHQR auto-verification webhook
Route::post('/webhooks/khqr/{slug}', [KhqrWebhookController::class, 'verify'])->middleware('throttle:60,1');

// Public customer menu hub (two options: online menu & Telegram bot) + customer bot webhook
Route::get('/menu-hub/{slug}', [CustomerMenuBotController::class, 'publicHub'])->middleware('throttle:120,1');
Route::post('/customer-bot/webhook/{slug}', [CustomerMenuBotController::class, 'webhook'])->middleware('throttle:120,1');

// Public no-login Staff Attendance QR Kiosk (/attendance/{slug})
Route::get('/attendance/{slug}', [StaffManagementController::class, 'publicInfo'])->middleware('throttle:60,1');
Route::post('/attendance/{slug}/check-location', [StaffManagementController::class, 'publicCheckLocation'])->middleware('throttle:60,1');
Route::post('/attendance/{slug}/scan', [StaffManagementController::class, 'publicScan'])->middleware('throttle:30,1');

// Loyalty Telegram bot webhook & Mini App verified binding
Route::post('/loyalty/telegram/webhook/{slug}', [LoyaltyTelegramController::class, 'webhook'])->middleware('throttle:120,1');
Route::post('/loyalty/telegram/mini-app/bind', [LoyaltyTelegramController::class, 'miniAppBind'])->middleware('throttle:30,1');

Route::middleware(['auth:sanctum', EnsureAccountIsActive::class, 'shop.active'])->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::put('/profile', [AuthController::class, 'updateProfile']);
    Route::post('/profile/photo', [AuthController::class, 'uploadProfilePhoto']);
    Route::delete('/profile/photo', [AuthController::class, 'deleteProfilePhoto']);

    // Super Admin Platform Routes
    Route::prefix('super-admin')->middleware('role:super_admin')->group(function () {
        Route::prefix('error-monitor')->group(function () {
            Route::get('/dashboard', [ErrorMonitorController::class, 'dashboard']);
            Route::get('/errors', [ErrorMonitorController::class, 'errors']);
            Route::patch('/errors/{errorId}/fixed', [ErrorMonitorController::class, 'markFixed'])->whereNumber('errorId');
            Route::post('/test/backend', [ErrorMonitorController::class, 'testBackend'])->middleware('throttle:2,1');
        });
        Route::get('/dashboard', [SuperAdminController::class, 'dashboard']);
        Route::get('/shops', [SuperAdminController::class, 'indexShops']);
        Route::post('/shops', [SuperAdminController::class, 'storeShop']);
        Route::put('/shops/{shop}', [SuperAdminController::class, 'updateShop']);
        Route::patch('/shops/{shop}/finance-module', [SuperAdminController::class, 'toggleFinanceModule']);
        Route::patch('/shops/{shop}/staff-management', [SuperAdminController::class, 'toggleStaffManagement']);
        Route::post('/shops/{shop}/logo', [SuperAdminController::class, 'uploadShopLogo']);
        Route::delete('/shops/{shop}/logo', [SuperAdminController::class, 'deleteShopLogo']);
        Route::delete('/shops/{shop}', [SuperAdminController::class, 'deleteShop']);
        Route::post('/shops/{shop}/clear-logins', [SuperAdminController::class, 'clearShopLogins']);
        Route::post('/clear-all-logins', [SuperAdminController::class, 'clearAllLogins']);
        Route::get('/bots', [SuperAdminController::class, 'indexBots']);
        Route::put('/shops/{shop}/bot', [SuperAdminController::class, 'saveShopBot']);
        Route::post('/shops/{shop}/bot/verify', [SuperAdminController::class, 'verifyShopBot']);
        Route::post('/shops/{shop}/customer-bot/verify', [SuperAdminController::class, 'verifyShopCustomerBot']);
        Route::post('/shops/{shop}/customer-bot/webhook', [SuperAdminController::class, 'setShopCustomerBotWebhook']);
        Route::post('/shops/{shop}/customer-bot/sync', [SuperAdminController::class, 'syncShopCustomerBot']);
        Route::post('/shops/{shop}/test-telegram', [SuperAdminController::class, 'testTelegramReport']);
        Route::get('/shops/{shop}/report-pdf', [SuperAdminController::class, 'downloadShopReportPdf']);
        Route::get('/telegram-logs', [SuperAdminController::class, 'telegramLogs']);
        Route::get('/audit-logs', [SuperAdminController::class, 'auditLogs']);
        Route::get('/settings', [SuperAdminController::class, 'getSettings']);
        Route::put('/settings', [SuperAdminController::class, 'saveSettings']);
        Route::post('/app-logo', [SuperAdminController::class, 'uploadAppLogo']);
        Route::delete('/app-logo', [SuperAdminController::class, 'deleteAppLogo']);
    });

    // Admin Shop Settings & System Health (admin or super_admin)
    Route::middleware('role:admin,super_admin')->group(function () {
        Route::get('/admin/shop', [PosController::class, 'getAdminShop']);
        Route::put('/admin/shop', [PosController::class, 'updateAdminShop']);
        Route::get('/admin/customer-bot', [CustomerMenuBotController::class, 'show']);
        Route::put('/admin/customer-bot', [CustomerMenuBotController::class, 'save']);
        Route::post('/admin/customer-bot/verify', [CustomerMenuBotController::class, 'verify']);
        Route::post('/admin/customer-bot/webhook', [CustomerMenuBotController::class, 'setWebhook']);
        Route::post('/admin/customer-bot/sync', [CustomerMenuBotController::class, 'sync']);
        Route::delete('/admin/customer-bot/token', [CustomerMenuBotController::class, 'deleteToken']);
        Route::get('/admin/customer-bot/subscribers', [CustomerMenuBotController::class, 'subscribers']);
        Route::post('/admin/shop/logo', [PosController::class, 'uploadAdminShopLogo']);
        Route::delete('/admin/shop/logo', [PosController::class, 'deleteAdminShopLogo']);
        Route::get('/admin/system-health', [SystemHealthController::class, 'snapshot']);
        Route::get('/admin/system-health/report', [SystemHealthController::class, 'report']);
        Route::put('/admin/system-health/bot', [SystemHealthController::class, 'saveBot']);
        Route::post('/admin/system-health/bot/test', [SystemHealthController::class, 'testBot']);
        Route::post('/admin/system-health/test-alert', [SystemHealthController::class, 'testAlert']);
        Route::get('/admin/activity-logs', [ActivityLogController::class, 'index']);
        Route::get('/admin/reports/pdf', [PosController::class, 'downloadReportPdf']);
        Route::post('/admin/reports/send-telegram', [PosController::class, 'sendReportTelegram']);
        Route::get('/cashiers', [PosController::class, 'cashiers']);
        Route::post('/cashiers', [PosController::class, 'storeCashier']);
        Route::put('/cashiers/{userId}', [PosController::class, 'updateCashier']);
        Route::delete('/cashiers/{userId}', [PosController::class, 'deleteCashier']);
        Route::put('/settings', [PosController::class, 'saveSettings']);
        Route::put('/preferences/language', [SuperAdminController::class, 'saveLanguagePreference']);
        Route::get('/slides', [SlideController::class, 'index']);
        Route::post('/slides', [SlideController::class, 'store']);
        Route::put('/slides/{slideId}', [SlideController::class, 'update']);
        Route::delete('/slides/{slideId}', [SlideController::class, 'destroy']);
    });

    // Pro-gated Stock Alerts (admin or super_admin with Pro plan)
    Route::middleware(['role:admin,super_admin', 'plan:pro'])->group(function () {
        Route::get('/stock-items', [StockItemController::class, 'index']);
        Route::get('/stock-items/history', [StockItemController::class, 'history']);
        Route::post('/stock-items', [StockItemController::class, 'store']);
        Route::post('/stock-items/{itemId}/restock', [StockItemController::class, 'restock']);
        Route::put('/stock-items/{itemId}', [StockItemController::class, 'update']);
        Route::delete('/stock-items/{itemId}', [StockItemController::class, 'destroy']);
    });

    // Super Admin Feature-Gated Income & Spending (Financial Tracking & Profit Analysis)
    Route::middleware(['role:admin,super_admin', 'finance.enabled'])->prefix('finance')->group(function () {
        Route::get('/transactions', [FinancialTransactionController::class, 'index']);
        Route::post('/transactions', [FinancialTransactionController::class, 'store']);
        Route::get('/transactions/{transactionId}', [FinancialTransactionController::class, 'show'])->whereNumber('transactionId');
        Route::put('/transactions/{transactionId}', [FinancialTransactionController::class, 'update'])->whereNumber('transactionId');
        Route::delete('/transactions/{transactionId}', [FinancialTransactionController::class, 'destroy'])->whereNumber('transactionId');
    });

    // Super Admin Pro-Gated Staff Management & QR Attendance
    Route::middleware(['role:admin,super_admin', 'staff.enabled'])->prefix('staff')->group(function () {
        Route::get('/members', [StaffManagementController::class, 'members']);
        Route::post('/members', [StaffManagementController::class, 'storeMember']);
        Route::put('/members/{memberId}', [StaffManagementController::class, 'updateMember'])->whereNumber('memberId');
        Route::delete('/members/{memberId}', [StaffManagementController::class, 'deleteMember'])->whereNumber('memberId');
        Route::post('/members/{memberId}/photo', [StaffManagementController::class, 'uploadMemberPhoto'])->whereNumber('memberId');
        Route::delete('/members/{memberId}/photo', [StaffManagementController::class, 'deleteMemberPhoto'])->whereNumber('memberId');
        Route::post('/members/{memberId}/rotate-qr', [StaffManagementController::class, 'rotateQrToken'])->whereNumber('memberId');
        Route::get('/attendance', [StaffManagementController::class, 'attendance']);
        Route::post('/attendance/manual', [StaffManagementController::class, 'storeManualAttendance']);
        Route::get('/location', [StaffManagementController::class, 'getLocationSettings']);
        Route::put('/location', [StaffManagementController::class, 'updateLocationSettings']);
    });

    Route::get('/bootstrap', [PosController::class, 'bootstrap']);
    Route::get('/pos/menu', [PosController::class, 'posMenu']);
    Route::get('/categories', [CategoryController::class, 'index']);
    Route::post('/categories', [CategoryController::class, 'store']);
    Route::put('/categories/{categoryId}', [CategoryController::class, 'update']);
    Route::delete('/categories/{categoryId}', [CategoryController::class, 'destroy']);

    Route::get('/products', [PosController::class, 'products']);
    Route::get('/products/summary', [PosController::class, 'productSummary']);
    Route::get('/exports/products', [RecordExportController::class, 'products']);
    Route::get('/exports/cashiers', [RecordExportController::class, 'cashiers']);
    Route::get('/exports/promotions', [RecordExportController::class, 'promotions']);
    Route::get('/exports/orders', [RecordExportController::class, 'orders']);
    Route::get('/exports/reports', [RecordExportController::class, 'report']);
    Route::post('/products', [PosController::class, 'storeProduct']);
    Route::put('/products/{productId}', [PosController::class, 'updateProduct']);
    Route::delete('/products/{productId}', [PosController::class, 'deleteProduct']);

    Route::get('/promotions', [PromotionController::class, 'index']);
    Route::post('/promotions', [PromotionController::class, 'store']);
    Route::put('/promotions/{promotionId}', [PromotionController::class, 'update']);
    Route::delete('/promotions/{promotionId}', [PromotionController::class, 'destroy']);

    Route::get('/loyalty/summary', [LoyaltyDashboardController::class, 'summary']);
    Route::get('/loyalty/cards', [LoyaltyCardController::class, 'index']);
    Route::post('/loyalty/cards', [LoyaltyCardController::class, 'store']);
    Route::get('/loyalty/cards/find', [LoyaltyCardController::class, 'find']);
    Route::post('/loyalty/cards/verify', [LoyaltyCardController::class, 'verify']);
    Route::get('/loyalty/cards/{cardId}', [LoyaltyCardController::class, 'show'])->whereNumber('cardId');
    Route::put('/loyalty/cards/{cardId}', [LoyaltyCardController::class, 'update'])->whereNumber('cardId');
    Route::delete('/loyalty/cards/{cardId}', [LoyaltyCardController::class, 'destroy'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/visits', [LoyaltyVisitController::class, 'store'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/redeem', [LoyaltyCardController::class, 'redeem'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/dispatch-card', [LoyaltyCardController::class, 'dispatchCard'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/dispatch-receipt', [LoyaltyCardController::class, 'dispatchReceipt'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/bind-link', [LoyaltyTelegramController::class, 'createBindLink'])->whereNumber('cardId');
    Route::post('/loyalty/cards/{cardId}/receipt-link', [LoyaltyTelegramController::class, 'createReceiptLink'])->whereNumber('cardId');
    Route::get('/loyalty/cards/{cardId}/transactions', [LoyaltyCardController::class, 'transactions'])->whereNumber('cardId');
    Route::get('/loyalty/cards/{cardId}/dispatch-logs', [LoyaltyCardController::class, 'dispatchLogs'])->whereNumber('cardId');
    Route::get('/loyalty/telegram/resolve/{startParam}', [LoyaltyTelegramController::class, 'resolveToken']);
    Route::post('/loyalty/rewards/{rewardId}/send', [LoyaltyRewardController::class, 'send'])->whereNumber('rewardId');
    Route::post('/loyalty/rewards/{rewardId}/void', [LoyaltyRewardController::class, 'void'])->whereNumber('rewardId');
    Route::post('/loyalty/campaigns/send', [LoyaltyCampaignController::class, 'send']);
    Route::get('/loyalty/rules', [LoyaltyRuleController::class, 'index']);
    Route::post('/loyalty/rules', [LoyaltyRuleController::class, 'store']);
    Route::put('/loyalty/rules/{ruleId}', [LoyaltyRuleController::class, 'update'])->whereNumber('ruleId');
    Route::delete('/loyalty/rules/{ruleId}', [LoyaltyRuleController::class, 'destroy'])->whereNumber('ruleId');
    Route::get('/loyalty/settings', [LoyaltyRuleController::class, 'settings']);
    Route::put('/loyalty/settings', [LoyaltyRuleController::class, 'saveSettings']);
    Route::post('/loyalty/telegram/test', [LoyaltyRuleController::class, 'testTelegram']);
    Route::post('/loyalty/telegram/sync', [LoyaltyRuleController::class, 'syncTelegram']);

    Route::get('/orders', [PosController::class, 'orders']);
    Route::post('/orders', [PosController::class, 'storeOrder'])->middleware('throttle:30,1');
    Route::get('/customer-bot/subscribers/lookup', [CustomerMenuBotController::class, 'lookupByPhone']);
    Route::post('/customer-bot/orders/{orderId}/send-invoice', [CustomerMenuBotController::class, 'sendInvoice']);
    Route::get('/admin/online-orders/dashboard', [PosController::class, 'onlineOrderDashboard']);
    Route::get('/shifts', [PosController::class, 'shifts']);
    Route::get('/shifts/daily-sales', [PosController::class, 'dailyShiftSales']);
    Route::put('/orders/{orderId}', [PosController::class, 'updateOrder']);
    Route::delete('/orders/{orderId}', [PosController::class, 'deleteOrder']);
    Route::patch('/orders/{orderId}/complete', [PosController::class, 'completeOrder']);
    Route::get('/reports', [PosController::class, 'report']);

    Route::post('/shifts/open', [PosController::class, 'openShift']);
    Route::post('/shifts/close', [PosController::class, 'closeShift']);
});
