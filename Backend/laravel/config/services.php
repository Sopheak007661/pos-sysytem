<?php

return [
    'monitor' => ['ingest_token' => env('MONITOR_INGEST_TOKEN')],
    'error_monitor' => [
        'enabled' => filter_var(env('ERROR_MONITOR_ENABLED', false), FILTER_VALIDATE_BOOL),
        'timezone' => env('ERROR_MONITOR_TIMEZONE', 'Asia/Phnom_Penh'),
        'alert_cooldown_minutes' => 60,
    ],

    'khqr' => [
        'webhook_secret' => env('KHQR_WEBHOOK_SECRET', ''),
    ],

    'telegram' => [
        'bot_token' => env('TELEGRAM_BOT_TOKEN', ''),
        'webhook_secret' => env('TELEGRAM_WEBHOOK_SECRET', ''),
        'error_alert_bot_token' => env('ERROR_ALERT_TELEGRAM_BOT_TOKEN', ''),
        'error_alert_chat_id' => env('ERROR_ALERT_TELEGRAM_CHAT_ID', ''),
    ],

    'sms' => [
        'webhook_url' => env('SMS_WEBHOOK_URL', ''),
        'webhook_token' => env('SMS_WEBHOOK_TOKEN', ''),
    ],

    'frontend' => [
        'url' => env('FRONTEND_URL', ''),
    ],

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
