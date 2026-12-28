<?php

$defaults = [
    'https://sopheak.spstech.space',
    'https://spstech.space',
    'https://www.spstech.space',
    'https://pos-system-web.sopheakp175.workers.dev',
    env('FRONTEND_URL', 'http://localhost:5173'),
];

// Fixed addresses above, plus any extra comma-separated origins from Railway env
$origins = implode(',', $defaults).','.env('CORS_ALLOWED_ORIGINS', '');
$patterns = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('CORS_ALLOWED_ORIGIN_PATTERNS', ''))
)));

return [
    'paths' => ['api/*'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    // Comma-separated list; spaces and trailing slashes are removed
    'allowed_origins' => array_values(array_unique(array_filter(array_map(
        fn ($origin) => rtrim(trim($origin), '/'),
        explode(',', $origins)
    )))),

    'allowed_origins_patterns' => $patterns,

    'allowed_headers' => ['Accept', 'Authorization', 'Content-Type', 'X-Requested-With', 'X-Shop-Id', 'X-App-Language'],

    'exposed_headers' => ['Content-Disposition'],

    'max_age' => 3600,

    // API authenticates via Authorization: Bearer tokens, not cookies.
    'supports_credentials' => false,
];