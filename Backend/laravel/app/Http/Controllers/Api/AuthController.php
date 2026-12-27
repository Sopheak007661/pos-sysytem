<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Shop;
use App\Models\User;
use App\Services\ActivityLogger;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::query()->with('shop')->where('email', $credentials['email'])->first();
        if (! $user || ! Hash::check($credentials['password'], $user->password)) {
            ActivityLogger::record('login_failed', null, 'user', null, ['email' => mb_strtolower($credentials['email'])], $request);
            throw ValidationException::withMessages([
                'email' => ['That email and password do not match an account.'],
            ]);
        }

        if (! $user->active) {
            ActivityLogger::record('login_blocked_disabled', $user, 'user', $user->id, ['email' => $user->email], $request);
            throw ValidationException::withMessages([
                'email' => ['This account has been disabled. Please contact your cafe manager.'],
            ]);
        }

        if ($user->role !== 'super_admin') {
            $shop = $user->shop;
            if (! $shop) {
                return response()->json([
                    'message' => 'This account is not assigned to an active shop.',
                    'code' => 'SHOP_NOT_ASSIGNED',
                ], 403);
            }
            if (! $shop->isAccessible()) {
                $isExpired = $shop->isExpired();
                ActivityLogger::record('login_blocked_shop_inactive', $user, 'shop', $shop->id, [
                    'status' => $isExpired ? Shop::STATUS_EXPIRED : $shop->status,
                ], $request, (int) $shop->id);

                return response()->json([
                    'message' => $isExpired
                        ? 'Your shop subscription has expired. Please contact the platform administrator to renew.'
                        : 'Your shop has been suspended. Please contact the platform administrator.',
                    'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
                    'status' => $isExpired ? Shop::STATUS_EXPIRED : $shop->status,
                    'expiresAt' => $shop->expires_at?->toISOString(),
                ], 403);
            }
        }

        ActivityLogger::record('login_success', $user, 'user', $user->id, [], $request);

        return response()->json([
            'token' => $user->createToken('pos-frontend')->plainTextToken,
            ...$this->sessionPayload($user),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        return response()->json($this->sessionPayload($user->loadMissing('shop')));
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json(['message' => 'Signed out.']);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User && in_array($user->role, ['super_admin', 'admin', 'cashier'], true), 403, 'Access denied.');

        // Cashiers may ONLY change their own password (with current password verification).
        if ($user->role === 'cashier') {
            $data = $request->validate([
                'currentPassword' => ['required', 'string'],
                'password' => ['required', 'string', 'min:6', 'confirmed'],
            ]);

            if (! Hash::check($data['currentPassword'], $user->password)) {
                throw ValidationException::withMessages([
                    'currentPassword' => ['The current password is incorrect.'],
                ]);
            }

            $user->password = $data['password'];
            $user->save();

            $currentTokenId = $user->currentAccessToken()?->id;
            $user->tokens()->when($currentTokenId, fn ($q) => $q->where('id', '!=', $currentTokenId))->delete();
            ActivityLogger::record('cashier_password_changed', $user, 'user', $user->id, [], $request);

            return response()->json($this->userData($user->refresh()));
        }

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'profileImageUrl' => ['nullable', 'string', 'max:500'],
            'currentPassword' => ['nullable', 'string', 'required_with:password'],
            'password' => ['nullable', 'string', 'min:6', 'confirmed'],
        ]);

        $passwordChanged = false;
        if (filled($data['password'] ?? null)) {
            if (! Hash::check($data['currentPassword'] ?? '', $user->password)) {
                throw ValidationException::withMessages([
                    'currentPassword' => ['The current password is incorrect.'],
                ]);
            }

            $user->password = $data['password'];
            $passwordChanged = true;
        }

        $attributes = ['name' => $data['name'], 'email' => $data['email']];
        if (array_key_exists('profileImageUrl', $data)) {
            $rawUrl = trim((string) ($data['profileImageUrl'] ?? ''));
            if ($rawUrl === '') {
                $oldPath = $user->profile_image;
                $attributes['profile_image'] = null;
                if ($oldPath && ! preg_match('#^https?://#i', $oldPath)) {
                    Storage::disk('public')->delete($oldPath);
                }
            } elseif (preg_match('#^https?://#i', $rawUrl) && filter_var($rawUrl, FILTER_VALIDATE_URL)) {
                $oldPath = $user->profile_image;
                $attributes['profile_image'] = $rawUrl;
                if ($oldPath && $oldPath !== $rawUrl && ! preg_match('#^https?://#i', $oldPath)) {
                    Storage::disk('public')->delete($oldPath);
                }
            } elseif (str_starts_with($rawUrl, '/storage/')) {
                $attributes['profile_image'] = ltrim(substr($rawUrl, strlen('/storage/')), '/');
            } else {
                throw ValidationException::withMessages([
                    'profileImageUrl' => ['Profile image link must start with http:// or https://.'],
                ]);
            }
        }

        $user->fill($attributes);
        $user->save();

        if ($passwordChanged) {
            $currentTokenId = $user->currentAccessToken()?->id;
            $user->tokens()->when($currentTokenId, fn ($q) => $q->where('id', '!=', $currentTokenId))->delete();
            ActivityLogger::record($user->role.'_password_changed', $user, 'user', $user->id, [], $request);
        }

        return response()->json($this->userData($user->refresh()));
    }

    public function uploadProfilePhoto(Request $request): JsonResponse
    {
        $user = $this->profileUser($request);
        $request->validate([
            'profileImage' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        $oldPath = $user->profile_image;
        $path = $request->file('profileImage')->store('profiles', 'public');
        if (! $path) {
            throw new RuntimeException('Unable to save the profile picture.');
        }

        $user->profile_image = $path;
        $user->save();

        if ($oldPath && $oldPath !== $path && ! preg_match('#^https?://#i', $oldPath) && ! Storage::disk('public')->delete($oldPath)) {
            Log::warning('Unable to delete the previous profile picture.', ['user_id' => $user->id, 'path' => $oldPath]);
        }

        return response()->json($this->userData($user->refresh()));
    }

    public function deleteProfilePhoto(Request $request): JsonResponse
    {
        $user = $this->profileUser($request);
        $oldPath = $user->profile_image;
        $user->profile_image = null;
        $user->save();

        if ($oldPath && ! preg_match('#^https?://#i', $oldPath) && ! Storage::disk('public')->delete($oldPath)) {
            Log::warning('Unable to delete a removed profile picture.', ['user_id' => $user->id, 'path' => $oldPath]);
        }

        return response()->json($this->userData($user->refresh()));
    }

    /** @return array<string, mixed> */
    public function sessionPayload(User $user): array
    {
        $shop = $this->resolveSessionShop($user);

        if ($user->role === 'super_admin') {
            $permissions = [
                'super_admin',
                'manage_shops',
                'view_platform_stats',
                'view_audit_logs',
                'pos',
                'reports',
                'public_menu',
                'menu_crud',
                'slides_crud',
                'promotions_crud',
                'staff_management',
                'loyalty',
                'table_qr_ordering',
                'khqr_auto_verify',
                'telegram_daily_report',
                'stock_alerts',
            ];
        } else {
            $permissions = $shop ? $shop->permissions() : [];
        }

        return [
            'user' => $this->userData($user),
            'role' => $user->role,
            'shop' => $shop?->toPublicArray(),
            'permissions' => $permissions,
        ];
    }

    public function userData(User $user): array
    {
        $profileImage = $user->profile_image
            ? (preg_match('#^https?://#i', $user->profile_image)
                ? $user->profile_image
                : '/storage/'.ltrim($user->profile_image, '/'))
            : null;

        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'shopId' => $user->shop_id,
            'active' => (bool) $user->active,
            'profileImage' => $profileImage,
        ];
    }

    private function resolveSessionShop(User $user): ?Shop
    {
        if ($user->role === 'super_admin') {
            return app(ShopContext::class)->resolveEffectiveShop();
        }

        return $user->relationLoaded('shop') ? $user->shop : ($user->shop_id ? Shop::query()->find($user->shop_id) : null);
    }

    private function profileUser(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && in_array($user->role, ['super_admin', 'admin', 'cashier'], true), 403, 'Only signed-in users can manage their own profile.');

        return $user;
    }
}
