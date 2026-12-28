<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\OrderOtp;
use App\Models\Shop;
use App\Services\OrderOtpService;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;

class OrderOtpController extends Controller
{
    private const OTP_TTL_MINUTES = 5;

    private const TOKEN_TTL_MINUTES = 15;

    private const MAX_ATTEMPTS = 5;

    private const RESEND_SECONDS = 45;

    public function send(Request $request, string $slug, OrderOtpService $service): JsonResponse
    {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            return response()->json([
                'message' => $shop->isExpired()
                    ? 'This shop subscription has expired.'
                    : 'This shop is currently suspended.',
                'code' => $shop->isExpired() ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
            ], 403);
        }

        if (! $shop->isPro() || ! $shop->allow_online_order) {
            return response()->json([
                'message' => 'Online ordering is currently disabled for this shop.',
                'code' => 'ONLINE_ORDER_DISABLED',
            ], 403);
        }

        if (! $shop->require_phone_otp) {
            return response()->json([
                'message' => 'Phone OTP verification is not required for this shop.',
                'sent' => false,
            ], 422);
        }

        $data = $request->validate([
            'phone' => ['required', 'string', 'max:40'],
        ]);

        $phone = $service->normalizePhone($data['phone']);
        $digitCount = strlen(preg_replace('/[^0-9]/', '', $phone) ?? '');
        if ($digitCount < 8 || $digitCount > 15) {
            return response()->json([
                'message' => 'Please enter a valid phone number (8 to 15 digits).',
            ], 422);
        }

        $code = $service->generateCode();

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($request, $shop, $phone, $code, $service): JsonResponse {
            // Check quick resend cooldown for the same shop + phone.
            $recent = OrderOtp::query()
                ->where('shop_id', $shop->id)
                ->where('phone', $phone)
                ->whereNull('used_at')
                ->where('created_at', '>=', now()->subSeconds(self::RESEND_SECONDS))
                ->orderByDesc('id')
                ->first();

            if ($recent) {
                $retryAfter = max(1, self::RESEND_SECONDS - (int) $recent->created_at->diffInSeconds(now()));

                return response()->json([
                    'message' => "Please wait {$retryAfter}s before requesting a new code.",
                    'resendAfterSeconds' => $retryAfter,
                ], 429);
            }

            // Invalidate prior unused OTP records for this shop + phone.
            OrderOtp::query()
                ->where('shop_id', $shop->id)
                ->where('phone', $phone)
                ->whereNull('used_at')
                ->update(['used_at' => now()]);

            $otp = OrderOtp::query()->create([
                'shop_id' => $shop->id,
                'phone' => $phone,
                'channel' => $shop->otp_channel ?: Shop::OTP_NONE,
                'code_hash' => Hash::make($code),
                'expires_at' => now()->addMinutes(self::OTP_TTL_MINUTES),
                'attempts' => 0,
                'request_ip' => $request->ip(),
            ]);

            try {
                $deliveredChannel = $service->deliver($shop, $phone, $code);
            } catch (RuntimeException $error) {
                $otp->delete();

                return response()->json([
                    'message' => $error->getMessage(),
                    'code' => 'OTP_DELIVERY_UNAVAILABLE',
                ], 503);
            }

            return response()->json([
                'sent' => true,
                'channel' => $deliveredChannel,
                'phone' => $phone,
                'expiresInSeconds' => self::OTP_TTL_MINUTES * 60,
                'resendAfterSeconds' => self::RESEND_SECONDS,
                'message' => $deliveredChannel === Shop::OTP_TELEGRAM
                    ? 'Verification code sent via Telegram.'
                    : 'Verification code sent via SMS.',
            ]);
        });
    }

    public function verify(Request $request, string $slug, OrderOtpService $service): JsonResponse
    {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            return response()->json([
                'message' => 'This shop menu is temporarily unavailable.',
            ], 403);
        }

        if (! $shop->isPro() || ! $shop->allow_online_order) {
            return response()->json([
                'message' => 'Online ordering is currently disabled for this shop.',
            ], 403);
        }

        $data = $request->validate([
            'phone' => ['required', 'string', 'max:40'],
            'code' => ['required', 'string', 'regex:/^[0-9]{6}$/'],
        ]);

        $phone = $service->normalizePhone($data['phone']);
        $code = trim($data['code']);

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop, $phone, $code): JsonResponse {
            return DB::transaction(function () use ($shop, $phone, $code): JsonResponse {
                $otp = OrderOtp::query()
                    ->where('shop_id', $shop->id)
                    ->where('phone', $phone)
                    ->whereNull('used_at')
                    ->whereNull('verified_at')
                    ->orderByDesc('id')
                    ->lockForUpdate()
                    ->first();

                if (! $otp) {
                    return response()->json([
                        'message' => 'No active verification code found. Please request a new code.',
                    ], 422);
                }

                if ($otp->expires_at->isPast()) {
                    $otp->update(['used_at' => now()]);

                    return response()->json([
                        'message' => 'This verification code has expired. Please request a new code.',
                    ], 422);
                }

                if ($otp->attempts >= self::MAX_ATTEMPTS) {
                    $otp->update(['used_at' => now()]);

                    return response()->json([
                        'message' => 'Too many incorrect attempts. Please request a new code.',
                    ], 429);
                }

                if (! Hash::check($code, $otp->code_hash)) {
                    $attempts = $otp->attempts + 1;
                    $updates = ['attempts' => $attempts];
                    if ($attempts >= self::MAX_ATTEMPTS) {
                        $updates['used_at'] = now();
                    }
                    $otp->update($updates);

                    $remaining = max(0, self::MAX_ATTEMPTS - $attempts);

                    return response()->json([
                        'message' => $remaining > 0
                            ? "Incorrect verification code. {$remaining} attempts remaining."
                            : 'Too many incorrect attempts. Please request a new code.',
                        'attemptsRemaining' => $remaining,
                    ], $remaining > 0 ? 422 : 429);
                }

                $rawToken = Str::random(64);
                $verifiedAt = now();
                $otp->update([
                    'verified_at' => $verifiedAt,
                    'verification_token' => hash('sha256', $rawToken),
                    'expires_at' => now()->addMinutes(self::TOKEN_TTL_MINUTES),
                ]);

                return response()->json([
                    'verified' => true,
                    'phone' => $phone,
                    'verificationToken' => $rawToken,
                    'verifiedAt' => $verifiedAt->toISOString(),
                    'expiresInSeconds' => self::TOKEN_TTL_MINUTES * 60,
                ]);
            });
        });
    }
}
