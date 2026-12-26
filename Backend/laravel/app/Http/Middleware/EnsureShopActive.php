<?php

namespace App\Http\Middleware;

use App\Models\Shop;
use App\Support\ShopContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureShopActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user) {
            return $next($request);
        }

        // Super admins always bypass shop status/expiration blocking.
        if ($user->role === 'super_admin') {
            return $next($request);
        }

        $shop = $user->shop_id ? Shop::query()->find($user->shop_id) : null;
        if (! $shop) {
            return response()->json([
                'message' => 'This account is not assigned to an active shop.',
                'code' => 'SHOP_NOT_ASSIGNED',
            ], 403);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'Your shop subscription has expired. Please contact the platform administrator to renew.'
                    : 'Your shop has been suspended. Please contact the platform administrator.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
                'status' => $isExpired ? Shop::STATUS_EXPIRED : $shop->status,
                'expiresAt' => $shop->expires_at?->toISOString(),
            ], 403);
        }

        app(ShopContext::class)->setShopId((int) $shop->id);

        return $next($request);
    }
}
