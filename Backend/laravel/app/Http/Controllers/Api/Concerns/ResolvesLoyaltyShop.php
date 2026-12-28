<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\Shop;
use App\Support\ShopContext;
use Illuminate\Http\Request;

trait ResolvesLoyaltyShop
{
    protected function resolveLoyaltyShopId(Request $request): int
    {
        $user = $request->user();
        abort_unless($user, 401, 'Authentication required.');

        $context = app(ShopContext::class);
        if ($user->role === 'super_admin') {
            $explicit = $context->getShopId();
            if ($explicit !== null && $explicit > 0) {
                return $explicit;
            }
            $headerShopId = $request->header('X-Shop-Id');
            abort_unless(
                $headerShopId !== null && ctype_digit((string) $headerShopId) && (int) $headerShopId > 0,
                422,
                'Select a shop (X-Shop-Id) before accessing shop loyalty records.'
            );

            return (int) $headerShopId;
        }

        abort_unless($user->shop_id !== null && (int) $user->shop_id > 0, 403, 'Account is not assigned to a shop.');

        return (int) $user->shop_id;
    }

    protected function resolveLoyaltyShop(Request $request): Shop
    {
        $shopId = $this->resolveLoyaltyShopId($request);
        $shop = Shop::query()->find($shopId);
        abort_unless($shop, 404, 'Shop not found.');

        return $shop;
    }
}
