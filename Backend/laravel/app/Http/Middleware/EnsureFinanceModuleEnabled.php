<?php

namespace App\Http\Middleware;

use App\Models\Shop;
use App\Support\ShopContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureFinanceModuleEnabled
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

        // Super admin may access when inspecting/supporting a shop.
        if ($user->role === 'super_admin') {
            if (! $shop) {
                return response()->json([
                    'message' => 'Select a shop before accessing financial transactions.',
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

        if (! (bool) ($shop->allow_finance_module ?? false)) {
            return response()->json([
                'message' => 'Pro Feature – Contact Super Admin to Enable.',
                'code' => 'FINANCE_PRO_REQUIRED',
                'requiredFlag' => 'allow_finance_module',
                'currentPlan' => strtolower((string) $shop->plan),
            ], 403);
        }

        return $next($request);
    }
}
