<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class TelegramMessenger
{
    private const BOT_TOKEN_SETTING_KEYS = ['loyalty_bot_token', 'monitor_bot_token'];

    public function botToken(?\App\Models\Shop $shop = null): ?string
    {
        $targetShop = $shop ?? app(\App\Support\ShopContext::class)->resolveEffectiveShop();
        if ($targetShop) {
            if (! $targetShop->telegram_bot_enabled) {
                return null;
            }
            $shopToken = $targetShop->decryptedTelegramBotToken();
            if ($shopToken !== null) {
                return $shopToken;
            }
        }

        $platformStored = DB::table('settings')->where('key', 'platform_telegram_bot_token')->value('value');
        if (filled($platformStored)) {
            try {
                $token = Crypt::decryptString((string) $platformStored);
                if (filled($token)) {
                    return trim($token);
                }
            } catch (\Throwable) {
                // ignore malformed ciphertext
            }
        }

        foreach (self::BOT_TOKEN_SETTING_KEYS as $key) {
            $stored = DB::table('settings')->where('key', $key)->value('value');
            if (blank($stored)) {
                continue;
            }

            try {
                $token = Crypt::decryptString($stored);
            } catch (\Throwable) {
                $token = null;
            }

            if (filled($token)) {
                return trim($token);
            }
        }

        $envToken = trim((string) env('TELEGRAM_BOT_TOKEN', ''));

        return $envToken !== '' ? $envToken : null;
    }

    public function isConfigured(?\App\Models\Shop $shop = null): bool
    {
        return filled($this->botToken($shop));
    }

    /** @return array{sent: bool, error: ?string} */
    public function send(string $chatId, string $message, ?\App\Models\Shop $shop = null): array
    {
        $chatId = trim($chatId);
        if ($chatId === '') {
            return ['sent' => false, 'error' => 'This customer has no Telegram chat ID saved.'];
        }

        $token = $this->botToken($shop);
        if (! $token) {
            return ['sent' => false, 'error' => 'No Telegram bot token is configured.'];
        }

        try {
            $response = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                'chat_id' => $chatId,
                'text' => $message,
                'disable_web_page_preview' => true,
            ]);
        } catch (ConnectionException) {
            return ['sent' => false, 'error' => 'Could not connect to Telegram.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            $description = $response->json('description');
            if (is_string($description) && stripos($description, 'chat not found') !== false) {
                $error = str_starts_with($chatId, '@')
                    ? "Telegram cannot message personal @username ({$chatId}). Use the customer's numeric Telegram chat ID, or have them press Start on the bot and sync."
                    : 'Telegram chat not found. Ask the customer to open your Telegram bot and press Start first, then sync or update their numeric chat ID.';

                return ['sent' => false, 'error' => mb_substr($error, 0, 240)];
            }

            return [
                'sent' => false,
                'error' => is_string($description) ? mb_substr($description, 0, 240) : 'Telegram rejected the message.',
            ];
        }

        return ['sent' => true, 'error' => null];
    }

    /** @return array{sent: bool, error: ?string} */
    public function sendDocument(
        string $chatId,
        string $fileContents,
        string $filename,
        string $caption = '',
        ?\App\Models\Shop $shop = null,
        ?string $tokenOverride = null,
    ): array {
        $chatId = trim($chatId);
        if ($chatId === '') {
            return ['sent' => false, 'error' => 'No Telegram chat ID configured.'];
        }

        $token = $tokenOverride !== null && trim($tokenOverride) !== ''
            ? trim($tokenOverride)
            : $this->botToken($shop);
        if (! $token) {
            return ['sent' => false, 'error' => 'No Telegram bot token is configured.'];
        }

        $payload = [
            'chat_id' => $chatId,
        ];
        if (trim($caption) !== '') {
            // Telegram Bot API caps sendDocument captions at 1024 characters.
            $payload['caption'] = mb_substr(trim($caption), 0, 1020);
        }

        try {
            $response = Http::timeout(25)
                ->attach('document', $fileContents, $filename, ['Content-Type' => 'application/pdf'])
                ->post("https://api.telegram.org/bot{$token}/sendDocument", $payload);
        } catch (ConnectionException) {
            return ['sent' => false, 'error' => 'Could not connect to Telegram.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            $description = $response->json('description');
            if (is_string($description) && stripos($description, 'chat not found') !== false) {
                $error = 'Telegram chat not found. Open your Telegram bot and press Start first, then verify the numeric chat ID.';

                return ['sent' => false, 'error' => $error];
            }

            return [
                'sent' => false,
                'error' => is_string($description) ? mb_substr($description, 0, 300) : 'Telegram API returned HTTP '.$response->status(),
            ];
        }

        return ['sent' => true, 'error' => null];
    }
}
