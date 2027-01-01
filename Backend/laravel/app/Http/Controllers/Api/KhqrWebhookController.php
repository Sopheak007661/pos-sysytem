<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\Shop;
use App\Services\ActivityLogger;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class KhqrWebhookController extends Controller
{
    /**
     * Pro-gated KHQR auto-verification webhook hook.
     * Verifies HMAC/shared secret header when KHQR_WEBHOOK_SECRET is configured.
     */
    public function verify(Request $request, string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            return response()->json(['message' => 'Shop is not active.'], 403);
        }

        if (! $shop->isPro()) {
            return response()->json([
                'message' => 'KHQR auto-verification requires the Pro plan.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $shop->plan,
            ], 403);
        }

        $secret = trim((string) config('services.khqr.webhook_secret', ''));
        if ($secret === '') {
            return response()->json([
                'message' => 'KHQR webhook verification is not configured on this server.',
                'code' => 'KHQR_WEBHOOK_NOT_CONFIGURED',
            ], 503);
        }

        $provided = (string) ($request->header('X-KHQR-Signature') ?: $request->header('X-Webhook-Secret', ''));
        $computed = hash_hmac('sha256', $request->getContent(), $secret);
        if ($provided === '' || (! hash_equals($secret, $provided) && ! hash_equals($computed, $provided))) {
            return response()->json(['message' => 'Invalid webhook signature.'], 401);
        }

        $data = $request->validate([
            'reference' => ['required', 'string', 'max:120'],
            'invoice' => ['nullable', 'string', 'max:80'],
            'amount' => ['nullable', 'numeric', 'gt:0'],
        ]);

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop, $data, $request): JsonResponse {
            $order = CafeOrder::query()
                ->where(function ($q) use ($data) {
                    $q->where('khqr_reference', $data['reference']);
                    if (filled($data['invoice'] ?? null)) {
                        $q->orWhere('invoice', $data['invoice']);
                    }
                })
                ->first();

            if (! $order) {
                return response()->json(['message' => 'Matching order not found.'], 404);
            }

            if (isset($data['amount']) && abs((float) $order->total - (float) $data['amount']) > 0.02) {
                return response()->json(['message' => 'Payment amount does not match order total.'], 422);
            }

            $order->update([
                'khqr_reference' => $data['reference'],
                'payment_verified_at' => now(),
                'payment_method' => 'QR payment',
                'status' => in_array($order->status, ['New', 'pending'], true) ? 'Paid' : $order->status,
            ]);

            ActivityLogger::record('khqr_payment_verified', null, 'order', $order->id, [
                'reference' => $data['reference'],
                'invoice' => $order->invoice,
            ], $request, (int) $shop->id);

            return response()->json([
                'verified' => true,
                'orderId' => $order->id,
                'invoice' => $order->invoice,
                'verifiedAt' => $order->payment_verified_at?->toISOString(),
            ]);
        });
    }
}
