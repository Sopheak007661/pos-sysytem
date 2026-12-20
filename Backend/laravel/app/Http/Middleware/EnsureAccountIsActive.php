<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()?->active) {
            $request->user()?->currentAccessToken()?->delete();

            return response()->json(['message' => 'This account has been disabled. Please contact your cafe manager.'], 403);
        }

        return $next($request);
    }
}
