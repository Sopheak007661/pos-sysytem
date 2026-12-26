<?php

namespace App\Services;

use App\Models\Shop;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class OrderOtpService
{
    public function normalizePhone(string $rawPhone): string
    {
        $trimmed = trim($rawPhone);
        $hasPlus = str_starts_with($trimmed, '+');
        $digits = preg_replace('/[^0-9]/', '', $trimmed) ?? '';

        return $hasPlus ? '+'.$digits : $digits;
    }

    public function generateCode(): string
    {
        return str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    }

    public function deliver(Shop $shop, string $phone, string $code): string
    {
        $channel = $shop->otp_channel ?: Shop::OTP_NONE;
        $message = sprintf(
            '%s verification code: %s (expires in 5 minutes). Phone: %s',
            $shop->name,
            $code,
            $phone
        );

        if ($channel === Shop::OTP_TELEGRAM) {
            $token = (string) (config('services.telegram.bot_token') ?: env('TELEGRAM_BOT_TOKEN', ''));
            $chatId = trim((string) ($shop->telegram_chat_id ?? ''));
            if ($token === '' || $chatId === '') {
                throw new RuntimeException('Telegram OTP delivery is not configured for this shop.');
            }

            $response = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", [
                'chat_id' => $chatId,
                'text' => $message,
            ]);

            if (! $response->successful()) {
                Log::warning('Failed sending Telegram OTP message.', [
                    'shop_id' => $shop->id,
                    'status' => $response->status(),
                ]);
                throw new RuntimeException('Could not send OTP via Telegram. Please try again later.');
            }

            return Shop::OTP_TELEGRAM;
        }

        if ($channel === Shop::OTP_SMS) {
            $webhookUrl = trim((string) env('SMS_WEBHOOK_URL', ''));
            $webhookToken = trim((string) env('SMS_WEBHOOK_TOKEN', ''));
            if ($webhookUrl === '') {
                throw new RuntimeException('SMS OTP provider is not configured on the server.');
            }

            $parsed = parse_url($webhookUrl);
            $scheme = strtolower((string) ($parsed['scheme'] ?? ''));
            if (! in_array($scheme, ['https', 'http'], true)) {
                throw new RuntimeException('SMS OTP provider URL must use HTTP or HTTPS.');
            }

            $request = Http::timeout(10)->acceptJson();
            if ($webhookToken !== '') {
                $request = $request->withToken($webhookToken);
            }

            $response = $request->post($webhookUrl, [
                'to' => $phone,
                'message' => $message,
                'shop' => $shop->name,
            ]);

            if (! $response->successful()) {
                Log::warning('Failed sending SMS OTP message.', [
                    'shop_id' => $shop->id,
                    'status' => $response->status(),
                ]);
                throw new RuntimeException('Could not send OTP SMS. Please try again later.');
            }

            return Shop::OTP_SMS;
        }

        throw new RuntimeException('Phone OTP delivery channel is not enabled for this shop.');
    }
}
