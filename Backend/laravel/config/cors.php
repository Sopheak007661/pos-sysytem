<?php

$defaults = [
    'https://sopheak.spstech.space',
    'https://spstech.space',
    'https://www.spstech.space',
    'https://pos-system-web.sopheakp175.workers.dev',
    env('FRONTEND_URL', 'http://localhost:5173'),
];

// Fixed addresses above, plus any extra ones from Railway
$origins = implode(',', $defaults) . ',' . env('CORS_ALLOWED_ORIGINS', '');

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['*'],

    // Comma-separated list; spaces and trailing slashes are removed
    'allowed_origins' => array_values(array_unique(array_filter(array_map(
        fn ($origin) => rtrim(trim($origin), '/'),
        explode(',', $origins)
    )))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,
];