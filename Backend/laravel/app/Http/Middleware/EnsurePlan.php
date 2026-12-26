<?php

namespace App\Http\Middleware;

use App\Models\Shop;
use App\Support\ShopContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePlan
{
    public function handle(Request $request, Closure $next, string $requiredPlan = Shop::PLAN_PRO): Response
    {
        $user = $request->user();

        // Super admin always bypasses plan gating when inspecting/supporting shops.
        if ($user && $user->role === 'super_admin') {
            return $next($request);
        }

        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if (! $shop && $user && $user->shop_id) {
            $shop = Shop::query()->find($user->shop_id);
        }

        if (! $shop) {
            return response()->json([
                'message' => 'No active shop found for this request.',
                'code' => 'SHOP_NOT_ASSIGNED',
            ], 403);
        }

        $required = strtolower(trim($requiredPlan));
        $current = strtolower((string) $shop->plan);

        if ($required === Shop::PLAN_PRO && $current !== Shop::PLAN_PRO) {
            return response()->json([
                'message' => 'Upgrade to the Pro plan to unlock this feature.',
                'code' => 'PLAN_UPGRADE_REQUIRED',
                'requiredPlan' => Shop::PLAN_PRO,
                'currentPlan' => $current,
            ], 403);
        }

        return $next($request);
    }
}
