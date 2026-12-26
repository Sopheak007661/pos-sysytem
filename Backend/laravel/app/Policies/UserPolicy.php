<?php

namespace App\Policies;

use App\Models\User;

class UserPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->isSuperAdmin() || $user->isAdmin();
    }

    public function view(User $actor, User $target): bool
    {
        if ($actor->isSuperAdmin()) {
            return true;
        }

        if ($actor->id === $target->id) {
            return true;
        }

        return $actor->isAdmin()
            && $target->isCashier()
            && $actor->shop_id !== null
            && (int) $actor->shop_id === (int) $target->shop_id;
    }

    public function createCashier(User $actor): bool
    {
        return $actor->isSuperAdmin() || $actor->isAdmin();
    }

    public function manageCashier(User $actor, User $target): bool
    {
        if ($target->isSuperAdmin()) {
            return false;
        }

        if ($actor->isSuperAdmin()) {
            return $target->isCashier();
        }

        return $actor->isAdmin()
            && $target->isCashier()
            && $actor->shop_id !== null
            && (int) $actor->shop_id === (int) $target->shop_id;
    }

    public function updateOwnProfile(User $actor): bool
    {
        return in_array($actor->role, ['super_admin', 'admin', 'cashier'], true);
    }
}
