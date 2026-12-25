<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\ActivityLogger;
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

        $user = User::query()->where('email', $credentials['email'])->first();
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

        ActivityLogger::record('login_success', $user, 'user', $user->id, [], $request);

        return response()->json([
            'token' => $user->createToken('pos-frontend')->plainTextToken,
            'user' => $this->userData($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json(['message' => 'Signed out.']);
    }

    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user?->role === 'admin', 403, 'Only a manager can update this profile.');

        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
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

        $user->fill(['name' => $data['name'], 'email' => $data['email']]);
        $user->save();

        if ($passwordChanged) {
            $currentTokenId = $user->currentAccessToken()?->id;
            $user->tokens()->when($currentTokenId, fn ($q) => $q->where('id', '!=', $currentTokenId))->delete();
            ActivityLogger::record('admin_password_changed', $user, 'user', $user->id, [], $request);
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

        if ($oldPath && $oldPath !== $path && ! Storage::disk('public')->delete($oldPath)) {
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

        if ($oldPath && ! Storage::disk('public')->delete($oldPath)) {
            Log::warning('Unable to delete a removed profile picture.', ['user_id' => $user->id, 'path' => $oldPath]);
        }

        return response()->json($this->userData($user->refresh()));
    }

    public function userData(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'active' => (bool) $user->active,
            'profileImage' => $user->profile_image ? '/storage/'.ltrim($user->profile_image, '/') : null,
        ];
    }

    private function profileUser(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User && in_array($user->role, ['admin', 'cashier'], true), 403, 'Only admins and cashiers can manage their own profile.');

        return $user;
    }
}
