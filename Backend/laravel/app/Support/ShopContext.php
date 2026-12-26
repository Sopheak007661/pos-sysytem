<?php

namespace App\Support;

use App\Models\Shop;
use Illuminate\Http\Request;

class ShopContext
{
    private ?int $shopId = null;

    private bool $bypass = false;

    public function setShopId(?int $shopId): void
    {
        $this->shopId = $shopId;
    }

    public function getShopId(): ?int
    {
        return $this->shopId;
    }

    public function setBypass(bool $bypass): void
    {
        $this->bypass = $bypass;
    }

    public function isBypassed(): bool
    {
        return $this->bypass;
    }

    public function reset(): void
    {
        $this->shopId = null;
        $this->bypass = false;
    }

    /**
     * Resolve the active tenant shop_id for the current request/context.
     * - Explicit ShopContext::setShopId() always wins (used by public /m/{slug}, cron commands, and super_admin support switch).
     * - Authenticated admin/cashier are strictly locked to their own user.shop_id.
     * - Authenticated super_admin bypasses scoping unless explicitly inspecting a shop via X-Shop-Id header.
     */
    public function resolveEffectiveShopId(): ?int
    {
        if ($this->bypass) {
            return null;
        }

        if ($this->shopId !== null) {
            return $this->shopId;
        }

        if (! app()->bound('request')) {
            return null;
        }

        $request = app('request');
        if (! $request instanceof Request) {
            return null;
        }

        $user = $request->user();
        if (! $user) {
            return null;
        }

        if ($user->role === 'super_admin') {
            $headerShopId = $request->header('X-Shop-Id');
            if ($headerShopId !== null && ctype_digit((string) $headerShopId)) {
                return (int) $headerShopId;
            }

            return null;
        }

        return $user->shop_id !== null ? (int) $user->shop_id : null;
    }

    public function resolveEffectiveShop(): ?Shop
    {
        $shopId = $this->resolveEffectiveShopId();
        if ($shopId === null) {
            return null;
        }

        return Shop::query()->find($shopId);
    }

    /** @template T */
    /** @param callable(): T $callback */
    /** @return T */
    public function runForShop(int $shopId, callable $callback): mixed
    {
        $previousShopId = $this->shopId;
        $previousBypass = $this->bypass;
        $this->shopId = $shopId;
        $this->bypass = false;
        try {
            return $callback();
        } finally {
            $this->shopId = $previousShopId;
            $this->bypass = $previousBypass;
        }
    }

    /** @template T */
    /** @param callable(): T $callback */
    /** @return T */
    public function runWithoutScope(callable $callback): mixed
    {
        $previousBypass = $this->bypass;
        $this->bypass = true;
        try {
            return $callback();
        } finally {
            $this->bypass = $previousBypass;
        }
    }
}
