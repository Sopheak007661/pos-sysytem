<?php

namespace App\Http\Middleware;

use App\Models\Shop;
use App\Support\ShopContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureStaffManagementEnabled
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json([
                'message' => 'Authentication is required.',
            ], 401);
        }

        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if (! $shop && $user->shop_id) {
            $shop = Shop::query()->find($user->shop_id);
        }

        // Super admin may inspect or manage any selected shop.
        if ($user->role === 'super_admin') {
            if (! $shop) {
                return response()->json([
                    'message' => 'Select a shop before managing staff and attendance.',
                    'code' => 'SHOP_NOT_SELECTED',
                ], 422);
            }

            return $next($request);
        }

        if (! $shop) {
            return response()->json([
                'message' => 'No active shop found for this request.',
                'code' => 'SHOP_NOT_ASSIGNED',
            ], 403);
        }

        if (! $shop->isPro() || ! (bool) ($shop->allow_staff_management ?? false)) {
            return response()->json([
                'message' => 'Pro Feature – Contact Super Admin to Enable.',
                'code' => 'STAFF_PRO_REQUIRED',
                'requiredFlag' => 'allow_staff_management',
                'currentPlan' => strtolower((string) $shop->plan),
            ], 403);
        }

        return $next($request);
    }
}
