<?php

namespace App\Services;

use App\Models\CafeOrder;
use App\Models\CustomerBotSubscriber;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyTelegramBinding;
use App\Models\Shop;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class CustomerMenuBotService
{
    /** @return array{ok: bool, username?: string, botId?: string, firstName?: string, error?: string} */
    public function verifyBot(Shop $shop): array
    {
        $token = $shop->decryptedCustomerBotToken();
        if (! $token) {
            return ['ok' => false, 'error' => 'No customer menu bot token is configured for this shop.'];
        }

        try {
            $response = Http::timeout(10)->get("https://api.telegram.org/bot{$token}/getMe");
        } catch (ConnectionException) {
            return ['ok' => false, 'error' => 'Could not connect to Telegram API.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            return [
                'ok' => false,
                'error' => mb_substr((string) ($response->json('description') ?: 'Telegram rejected the bot token.'), 0, 240),
            ];
        }

        $username = ltrim(trim((string) ($response->json('result.username') ?? '')), '@');
        if ($username !== '') {
            $shop->forceFill(['customer_bot_username' => $username])->save();
        }

        return [
            'ok' => true,
            'username' => $username,
            'botId' => (string) ($response->json('result.id') ?? ''),
            'firstName' => (string) ($response->json('result.first_name') ?? ''),
        ];
    }

    /** @return array{ok: bool, webhookUrl?: string, error?: string} */
    public function registerWebhook(Shop $shop, string $publicBaseUrl): array
    {
        $token = $shop->decryptedCustomerBotToken();
        if (! $token) {
            return ['ok' => false, 'error' => 'No customer menu bot token is configured for this shop.'];
        }

        $base = rtrim(trim($publicBaseUrl), '/');
        if (! preg_match('#^https://#i', $base)) {
            return ['ok' => false, 'error' => 'Telegram requires an HTTPS webhook URL.'];
        }

        $secret = $shop->decryptedCustomerBotWebhookSecret();
        if (! $secret) {
            $secret = Str::lower(bin2hex(random_bytes(24)));
            $shop->forceFill(['customer_bot_webhook_secret' => Crypt::encryptString($secret)])->save();
        }

        $webhookUrl = "{$base}/api/customer-bot/webhook/{$shop->slug}";

        try {
            $response = Http::timeout(12)->post("https://api.telegram.org/bot{$token}/setWebhook", [
                'url' => $webhookUrl,
                'secret_token' => $secret,
                'allowed_updates' => ['message'],
            ]);
        } catch (ConnectionException) {
            return ['ok' => false, 'error' => 'Could not connect to Telegram API.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            return [
                'ok' => false,
                'error' => mb_substr((string) ($response->json('description') ?: 'Telegram rejected webhook setup.'), 0, 240),
            ];
        }

        return ['ok' => true, 'webhookUrl' => $webhookUrl];
    }

    /** @return array{ok: bool, synced: int, newSubscribers: int, error?: string} */
    public function syncSubscribers(Shop $shop, string $menuBaseUrl = ''): array
    {
        $token = $shop->decryptedCustomerBotToken();
        if (! $token) {
            return ['ok' => false, 'synced' => 0, 'newSubscribers' => 0, 'error' => 'No customer menu bot token is configured.'];
        }

        try {
            $response = Http::timeout(12)->get("https://api.telegram.org/bot{$token}/getUpdates", [
                'limit' => 100,
                'allowed_updates' => ['message'],
            ]);
        } catch (ConnectionException) {
            return ['ok' => false, 'synced' => 0, 'newSubscribers' => 0, 'error' => 'Could not connect to Telegram API.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            $desc = (string) ($response->json('description') ?: 'Telegram rejected sync request.');

            return ['ok' => false, 'synced' => 0, 'newSubscribers' => 0, 'error' => mb_substr($desc, 0, 240)];
        }

        $synced = 0;
        $newCount = 0;
        foreach ((array) $response->json('result', []) as $update) {
            $message = $update['message'] ?? null;
            if (! is_array($message)) {
                continue;
            }
            $res = $this->handleIncomingMessage($shop, $message, $menuBaseUrl, false);
            if ($res['handled']) {
                $synced++;
                if ($res['isNew']) {
                    $newCount++;
                }
            }
        }

        return ['ok' => true, 'synced' => $synced, 'newSubscribers' => $newCount];
    }

    /**
     * Handle incoming Telegram message (/start, /menu, or contact share).
     * Verifies contact.user_id === from.id to prevent phone spoofing.
     * Alerts shop admin chat when a new customer joins!
     *
     * @return array{handled: bool, isNew: bool, action: string, subscriber?: CustomerBotSubscriber}
     */
    public function handleIncomingMessage(Shop $shop, array $message, string $menuBaseUrl = '', bool $sendReplies = true): array
    {
        $chatId = isset($message['chat']['id']) ? trim((string) $message['chat']['id']) : '';
        if ($chatId === '' || ! preg_match('/^-?\d{5,20}$/', $chatId)) {
            return ['handled' => false, 'isNew' => false, 'action' => 'ignored'];
        }

        $fromId = isset($message['from']['id']) ? (string) $message['from']['id'] : '';
        $username = isset($message['chat']['username']) ? ltrim(trim((string) $message['chat']['username']), '@') : null;
        $firstName = isset($message['chat']['first_name']) ? mb_substr(trim((string) $message['chat']['first_name']), 0, 120) : null;
        $lastName = isset($message['chat']['last_name']) ? mb_substr(trim((string) $message['chat']['last_name']), 0, 120) : null;
        $text = trim((string) ($message['text'] ?? ''));

        $subscriber = CustomerBotSubscriber::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->where('telegram_chat_id', $chatId)
            ->first();

        $isNew = $subscriber === null;
        if ($isNew) {
            $subscriber = CustomerBotSubscriber::withoutShopScope()->create([
                'shop_id' => $shop->id,
                'telegram_chat_id' => $chatId,
                'telegram_username' => $username ?: null,
                'first_name' => $firstName ?: null,
                'last_name' => $lastName ?: null,
                'source' => isset($message['contact']) ? 'contact' : 'start',
                'joined_at' => now(),
                'last_seen_at' => now(),
            ]);
        } else {
            $subscriber->forceFill([
                'telegram_username' => $username ?: $subscriber->telegram_username,
                'first_name' => $firstName ?: $subscriber->first_name,
                'last_name' => $lastName ?: $subscriber->last_name,
                'last_seen_at' => now(),
            ])->save();
        }

        $action = 'seen';
        $phoneJustLinked = false;
        $loyaltyLinked = false;

        // Handle verified Save Points / Loyalty deep links (/start bind_<token> or /start rcpt_<token>)
        if (preg_match('/^\/start(?:@\w+)?\s+((?:bind|rcpt)_[A-Za-z0-9_]+)$/i', $text, $loyaltyMatches)) {
            $startParam = $loyaltyMatches[1];
            try {
                $tokens = app(LoyaltyTokenService::class);
                if (str_starts_with(strtolower($startParam), 'bind_')) {
                    $result = $tokens->completeBinding(
                        $startParam,
                        $chatId,
                        $username ?: null,
                        LoyaltyTelegramBinding::VIA_BOT_START,
                        (int) $shop->id,
                    );
                    $card = $result['card'];
                    $loyaltyLinked = true;
                    $action = 'loyalty_bound';
                    if ($sendReplies) {
                        $this->sendMessage(
                            $shop,
                            $chatId,
                            "{$shop->name}: Your Telegram is now linked to loyalty card ".($card->member_code ?: $card->code)." ({$card->name}).",
                        );
                    }
                } else {
                    $resolved = $tokens->verifyAndResolve($startParam, (int) $shop->id);
                    if ($resolved['order'] !== null) {
                        $action = 'loyalty_receipt';
                        if ($sendReplies) {
                            $receiptMsg = app(LoyaltyDispatchService::class)->formatReceiptMessage($shop, $resolved['card'], $resolved['order']);
                            $this->sendMessage($shop, $chatId, $receiptMsg);
                        }
                    }
                }
            } catch (\Throwable) {
                if ($sendReplies) {
                    $this->sendMessage($shop, $chatId, 'This loyalty link is invalid or expired. Please request a new link from the counter.');
                }
            }

            if ($subscriber->admin_alerted_at === null && filled($shop->customer_bot_admin_chat_id)) {
                $this->alertAdminNewSubscriber($shop, $subscriber);
                $subscriber->forceFill(['admin_alerted_at' => now()])->save();
            }

            return [
                'handled' => true,
                'isNew' => $isNew,
                'action' => $action,
                'loyaltyLinked' => $loyaltyLinked,
                'subscriber' => $subscriber->refresh(),
            ];
        }

        // Verified phone sharing via Telegram contact button (prevent spoofing other users' contacts)
        if (isset($message['contact']) && is_array($message['contact'])) {
            $contactUserId = isset($message['contact']['user_id']) ? (string) $message['contact']['user_id'] : '';
            $rawPhone = trim((string) ($message['contact']['phone_number'] ?? ''));
            if ($rawPhone !== '' && ($contactUserId === '' || $fromId === '' || $contactUserId === $fromId)) {
                $normalized = CustomerBotSubscriber::normalizePhone($rawPhone);
                if ($normalized !== '') {
                    $subscriber->forceFill([
                        'phone' => mb_substr($rawPhone, 0, 40),
                        'phone_normalized' => $normalized,
                        'source' => 'contact',
                    ])->save();
                    $phoneJustLinked = true;
                    $action = 'phone_linked';
                    if ($this->linkSubscriberToLoyaltyCard($shop, $subscriber)) {
                        $loyaltyLinked = true;
                    }
                }
            }
        }

        // Alert shop admin on new customer join (once per subscriber)
        if ($subscriber->admin_alerted_at === null && filled($shop->customer_bot_admin_chat_id)) {
            $this->alertAdminNewSubscriber($shop, $subscriber);
            $subscriber->forceFill(['admin_alerted_at' => now()])->save();
        }

        if ($sendReplies) {
            if ($phoneJustLinked) {
                $this->sendMessage(
                    $shop,
                    $chatId,
                    $this->formatPhoneLinkedReply($shop, $subscriber),
                    $this->menuInlineKeyboard($shop, $menuBaseUrl),
                );
            } elseif (preg_match('/^\/(start|menu)(?:@\w+)?(\s|$)/i', $text) || $isNew) {
                $action = 'welcome';
                $this->sendWelcomeWithMenuAndContactButton($shop, $chatId, $menuBaseUrl, filled($subscriber->phone_normalized));
            }
        }

        return [
            'handled' => true,
            'isNew' => $isNew,
            'action' => $action,
            'loyaltyLinked' => $loyaltyLinked,
            'subscriber' => $subscriber->refresh(),
        ];
    }

    /**
     * Match a single phone-verified CustomerBotSubscriber to an unlinked LoyaltyCard in the same shop.
     * Respects the (shop_id, telegram_chat_id) unique constraint.
     */
    public function linkSubscriberToLoyaltyCard(Shop $shop, CustomerBotSubscriber $subscriber): bool
    {
        $chatId = trim((string) ($subscriber->telegram_chat_id ?? ''));
        $normalized = CustomerBotSubscriber::normalizePhone((string) ($subscriber->phone_normalized ?: $subscriber->phone ?: ''));
        if ($chatId === '' || strlen($normalized) < 7) {
            return false;
        }

        $alreadyLinked = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->where('telegram_chat_id', $chatId)
            ->exists();
        if ($alreadyLinked) {
            return false;
        }

        $suffix = substr($normalized, -8);
        $cards = LoyaltyCard::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereNotNull('phone')
            ->where('phone', '!=', '')
            ->get(['id', 'phone', 'telegram_chat_id']);

        foreach ($cards as $card) {
            $cardPhone = CustomerBotSubscriber::normalizePhone((string) $card->phone);
            if ($cardPhone === '' || ($cardPhone !== $normalized && substr($cardPhone, -8) !== $suffix)) {
                continue;
            }
            if ((string) $card->telegram_chat_id === $chatId) {
                return false;
            }
            LoyaltyCard::withoutShopScope()
                ->where('shop_id', $shop->id)
                ->whereKey($card->id)
                ->update(['telegram_chat_id' => $chatId]);

            return true;
        }

        return false;
    }

    /**
     * Link all existing phone-verified CustomerBotSubscribers in a shop to matching LoyaltyCards.
     */
    public function linkSubscribersToLoyaltyCards(Shop $shop): int
    {
        $linked = 0;
        $subscribers = CustomerBotSubscriber::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereNotNull('phone_normalized')
            ->where('phone_normalized', '!=', '')
            ->orderByDesc('last_seen_at')
            ->get();

        foreach ($subscribers as $subscriber) {
            if ($this->linkSubscriberToLoyaltyCard($shop, $subscriber)) {
                $linked++;
            }
        }

        return $linked;
    }

    public function findSubscriberByPhone(Shop $shop, string $phone): ?CustomerBotSubscriber
    {
        $normalized = CustomerBotSubscriber::normalizePhone($phone);
        if (strlen($normalized) < 7) {
            return null;
        }

        $exact = CustomerBotSubscriber::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->where('phone_normalized', $normalized)
            ->orderByDesc('last_seen_at')
            ->first();

        if ($exact) {
            return $exact;
        }

        // Fallback match on trailing 8 digits for differing country-code formatting within the same shop.
        $suffix = substr($normalized, -8);

        return CustomerBotSubscriber::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->whereNotNull('phone_normalized')
            ->where('phone_normalized', 'like', '%'.$suffix)
            ->orderByDesc('last_seen_at')
            ->first();
    }

    /** @return array{sent: bool, matched: bool, error: ?string, subscriberName?: string} */
    public function sendInvoiceByPhone(Shop $shop, CafeOrder $order, string $phone, ?string $language = null): array
    {
        if ((int) $order->shop_id !== (int) $shop->id) {
            return ['sent' => false, 'matched' => false, 'error' => 'Order does not belong to this shop.'];
        }

        if (! $shop->hasCustomerBotToken()) {
            return ['sent' => false, 'matched' => false, 'error' => 'Customer menu Telegram bot is not configured for this shop.'];
        }

        $subscriber = $this->findSubscriberByPhone($shop, $phone);
        if (! $subscriber) {
            return [
                'sent' => false,
                'matched' => false,
                'error' => 'No joined customer matches this phone number on the shop bot.',
            ];
        }

        $lang = TelegramDailyReportService::resolveLanguage(null, $language);
        $message = $this->formatInvoiceMessage($shop, $order, $lang);
        $result = $this->sendMessage($shop, $subscriber->telegram_chat_id, $message);

        return [
            'sent' => $result['sent'],
            'matched' => true,
            'error' => $result['error'],
            'subscriberName' => $subscriber->displayName(),
        ];
    }

    private function alertAdminNewSubscriber(Shop $shop, CustomerBotSubscriber $subscriber): void
    {
        $adminChatId = trim((string) ($shop->customer_bot_admin_chat_id ?? ''));
        if ($adminChatId === '') {
            return;
        }

        $lang = TelegramDailyReportService::resolveLanguage();
        $userLabel = $subscriber->displayName();
        $handle = filled($subscriber->telegram_username) ? '@'.ltrim((string) $subscriber->telegram_username, '@') : '—';
        $phone = filled($subscriber->phone) ? $subscriber->phone : ($lang === 'km' ? 'មិនទាន់ផ្ញើលេខ' : 'Not shared yet');

        $lines = $lang === 'km'
            ? [
                "🔔 អតិថិជនថ្មីបានចូលរួមបូត — {$shop->name}",
                "ឈ្មោះ: {$userLabel}",
                "Username: {$handle}",
                "ទូរស័ព្ទ: {$phone}",
                'ពេលវេលា: '.now('Asia/Phnom_Penh')->format('Y-m-d H:i'),
            ]
            : [
                "🔔 New customer joined bot — {$shop->name}",
                "Name: {$userLabel}",
                "Username: {$handle}",
                "Phone: {$phone}",
                'Time: '.now('Asia/Phnom_Penh')->format('Y-m-d H:i'),
            ];

        $this->sendMessage($shop, $adminChatId, implode("\n", $lines));
    }

    private function sendWelcomeWithMenuAndContactButton(Shop $shop, string $chatId, string $menuBaseUrl, bool $hasPhone): void
    {
        $lang = TelegramDailyReportService::resolveLanguage();
        $menuUrl = $this->resolvePublicMenuUrl($shop, $menuBaseUrl);

        $text = $lang === 'km'
            ? implode("\n", array_filter([
                "សូមស្វាគមន៍មកកាន់ {$shop->name}! ☕",
                'ចុចប៊ូតុងខាងក្រោមដើម្បីមើលម៉ឺនុយអនឡាញដោយមិនបាច់ចូលគណនី។',
                $hasPhone ? null : 'ចុច "ផ្ញើលេខទូរស័ព្ទ" ដើម្បីទទួលវិក្កយបត្រតាម Telegram ដោយស្វ័យប្រវត្តិ។',
            ]))
            : implode("\n", array_filter([
                "Welcome to {$shop->name}! ☕",
                'Tap below to view our online menu (no login required).',
                $hasPhone ? null : 'Tap "Share phone number" to receive your receipts directly here.',
            ]));

        $replyMarkup = null;
        $inlineRows = [];
        if ($menuUrl !== '') {
            $inlineRows[] = [[
                'text' => $lang === 'km' ? '📖 បើកម៉ឺនុយអនឡាញ' : '📖 Open Online Menu',
                'url' => $menuUrl,
            ]];
        }

        if ($inlineRows !== []) {
            $this->sendMessage($shop, $chatId, $text, ['inline_keyboard' => $inlineRows]);
            if (! $hasPhone) {
                $replyMarkup = [
                    'keyboard' => [[
                        [
                            'text' => $lang === 'km' ? '📱 ផ្ញើលេខទូរស័ព្ទ (ទទួលវិក្កយបត្រ)' : '📱 Share phone number (for invoices)',
                            'request_contact' => true,
                        ],
                    ]],
                    'resize_keyboard' => true,
                    'one_time_keyboard' => true,
                ];
                $prompt = $lang === 'km'
                    ? 'ផ្ញើលេខទូរស័ព្ទរបស់អ្នកដើម្បីភ្ជាប់ការទទួលវិក្កយបត្រ។'
                    : 'Share your phone number to receive invoices in this chat.';
                $this->sendMessage($shop, $chatId, $prompt, $replyMarkup);
            }

            return;
        }

        $this->sendMessage($shop, $chatId, $text);
    }

    private function formatPhoneLinkedReply(Shop $shop, CustomerBotSubscriber $subscriber): string
    {
        $lang = TelegramDailyReportService::resolveLanguage();

        return $lang === 'km'
            ? "✅ បានភ្ជាប់លេខទូរស័ព្ទ {$subscriber->phone} ជាមួយ {$shop->name} រួចរាល់! វិក្កយបត្របន្ទាប់របស់អ្នកនឹងត្រូវផ្ញើមកទីនេះ។"
            : "✅ Your phone number {$subscriber->phone} is now linked with {$shop->name}! Future invoices will be sent directly here.";
    }

    private function menuInlineKeyboard(Shop $shop, string $menuBaseUrl): ?array
    {
        $menuUrl = $this->resolvePublicMenuUrl($shop, $menuBaseUrl);
        if ($menuUrl === '') {
            return null;
        }
        $lang = TelegramDailyReportService::resolveLanguage();

        return [
            'inline_keyboard' => [[
                [
                    'text' => $lang === 'km' ? '📖 បើកម៉ឺនុយអនឡាញ' : '📖 Open Online Menu',
                    'url' => $menuUrl,
                ],
            ]],
        ];
    }

    public function formatInvoiceMessage(Shop $shop, CafeOrder $order, string $lang = 'km'): string
    {
        $order->loadMissing('items');
        $isKm = $lang === 'km';
        $exchangeRate = (float) ($shop->exchange_rate ?: 4000);
        $totalUsd = number_format((float) $order->total, 2, '.', '');
        $totalKhr = number_format(round((float) $order->total * $exchangeRate), 0, '.', ',');
        $date = $order->created_at?->timezone('Asia/Phnom_Penh')->format('Y-m-d H:i') ?: now('Asia/Phnom_Penh')->format('Y-m-d H:i');

        $lines = [
            $isKm ? "🧾 វិក្កយបត្រ — {$shop->name}" : "🧾 Invoice — {$shop->name}",
            ($isKm ? 'លេខវិក្កយបត្រ' : 'Invoice').": {$order->invoice}",
            ($isKm ? 'កាលបរិច្ឆេទ' : 'Date').": {$date}",
        ];

        $fulfillment = $this->formatFulfillmentLabel($order, $isKm);
        if ($fulfillment !== '') {
            $lines[] = ($isKm ? 'ប្រភេទកម្ម៉ង់' : 'Order type').": {$fulfillment}";
        }
        if (filled($order->customer_name)) {
            $lines[] = ($isKm ? 'អតិថិជន' : 'Customer').": {$order->customer_name}";
        }
        if (filled($order->customer_phone)) {
            $lines[] = ($isKm ? 'លេខទូរស័ព្ទ' : 'Phone').": {$order->customer_phone}";
        }
        if (filled($order->delivery_address)) {
            $lines[] = ($isKm ? 'អាសយដ្ឋានដឹកជញ្ជូន' : 'Delivery address').": {$order->delivery_address}";
        }
        $mapsUrl = self::resolveMapsUrl($order);
        if ($mapsUrl !== null) {
            $lines[] = ($isKm ? 'ទីតាំងផែនទី' : 'Map link').": {$mapsUrl}";
        }
        if (filled($order->customer_notes)) {
            $lines[] = ($isKm ? 'កំណត់ចំណាំ' : 'Notes').": {$order->customer_notes}";
        }

        $lines[] = '------------------------';

        foreach ($order->items as $item) {
            $lineTotal = number_format((float) $item->price * (int) $item->quantity, 2, '.', '');
            $lines[] = "{$item->quantity}× {$item->name} — \${$lineTotal}";
        }

        $lines[] = '------------------------';
        $subtotal = number_format((float) $order->subtotal, 2, '.', '');
        $tax = number_format((float) $order->tax, 2, '.', '');
        $lines[] = ($isKm ? 'សរុបរង' : 'Subtotal').": \${$subtotal}";
        if ((float) ($order->loyalty_discount ?? 0) > 0) {
            $disc = number_format((float) $order->loyalty_discount, 2, '.', '');
            $lines[] = ($isKm ? 'បញ្ចុះតម្លៃ' : 'Discount').": -\${$disc}";
        }
        $lines[] = ($isKm ? 'ពន្ធ' : 'Tax').": \${$tax}";
        $lines[] = ($isKm ? 'សរុប' : 'Total').": \${$totalUsd} / {$totalKhr} KHR";
        $lines[] = ($isKm ? 'បង់ប្រាក់តាម' : 'Payment').": {$order->payment_method}";
        $lines[] = '';
        $lines[] = $isKm ? 'សូមអរគុណដែលបានមកគាំទ្រ! ☕' : 'Thank you for your order! ☕';

        return implode("\n", $lines);
    }

    public function notifyShopNewOnlineOrder(Shop $shop, CafeOrder $order): void
    {
        $adminChatId = trim((string) ($shop->customer_bot_admin_chat_id ?: $shop->telegram_chat_id ?: ''));
        if ($adminChatId === '') {
            return;
        }

        $order->loadMissing('items');
        $isKm = TelegramDailyReportService::resolveLanguage() === 'km';
        $exchangeRate = (float) ($shop->exchange_rate ?: 4000);
        $totalUsd = number_format((float) $order->total, 2, '.', '');
        $totalKhr = number_format(round((float) $order->total * $exchangeRate), 0, '.', ',');
        $fulfillment = $this->formatFulfillmentLabel($order, $isKm);
        $mapsUrl = self::resolveMapsUrl($order);

        $lines = [
            $isKm ? "🛒 មានការបញ្ជាទិញអនឡាញថ្មី — {$shop->name}" : "🛒 New Online Order — {$shop->name}",
            ($isKm ? 'លេខវិក្កយបត្រ' : 'Invoice').": {$order->invoice}",
        ];
        if ($fulfillment !== '') {
            $lines[] = ($isKm ? 'ប្រភេទ' : 'Type').": {$fulfillment}";
        }
        if (filled($order->customer_name)) {
            $lines[] = ($isKm ? 'អតិថិជន' : 'Customer').": {$order->customer_name}";
        }
        if (filled($order->customer_phone)) {
            $lines[] = ($isKm ? 'ទូរស័ព្ទ' : 'Phone').": {$order->customer_phone}";
        }
        if (filled($order->delivery_address)) {
            $lines[] = ($isKm ? 'អាសយដ្ឋានដឹកជញ្ជូន' : 'Address').": {$order->delivery_address}";
        }
        if ($mapsUrl !== null) {
            $lines[] = ($isKm ? '📍 ផែនទីទីតាំង' : '📍 Map link').": {$mapsUrl}";
        }
        if (filled($order->customer_notes)) {
            $lines[] = ($isKm ? '📝 កំណត់ចំណាំ' : '📝 Notes').": {$order->customer_notes}";
        }

        $lines[] = '------------------------';
        foreach ($order->items as $item) {
            $lineTotal = number_format((float) $item->price * (int) $item->quantity, 2, '.', '');
            $lines[] = "{$item->quantity}× {$item->name} — \${$lineTotal}";
        }
        $lines[] = '------------------------';
        $lines[] = ($isKm ? 'សរុប' : 'Total').": \${$totalUsd} / {$totalKhr} KHR";

        $text = implode("\n", $lines);
        $replyMarkup = $mapsUrl !== null
            ? [
                'inline_keyboard' => [[
                    [
                        'text' => $isKm ? '📍 បើកផែនទីដឹកជញ្ជូន' : '📍 Open Delivery Map',
                        'url' => $mapsUrl,
                    ],
                ]],
            ]
            : null;

        if ($shop->hasCustomerBotToken() && filled($shop->customer_bot_admin_chat_id)) {
            $this->sendMessage($shop, $adminChatId, $text, $replyMarkup);

            return;
        }

        // Fallback to the shop's main Telegram bot when only telegram_chat_id is configured.
        $messenger = app(TelegramMessenger::class);
        if ($messenger->isConfigured($shop)) {
            $messenger->send($adminChatId, $text, $shop);
        }
    }

    public static function resolveMapsUrl(CafeOrder $order): ?string
    {
        if ($order->latitude !== null && $order->longitude !== null) {
            $lat = (float) $order->latitude;
            $lng = (float) $order->longitude;
            if ($lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180) {
                return 'https://maps.google.com/?q='.rawurlencode("{$lat},{$lng}");
            }
        }

        $address = trim((string) ($order->delivery_address ?? ''));
        if ($address === '') {
            return null;
        }

        if (preg_match('/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/', $address, $m)) {
            $lat = (float) $m[1];
            $lng = (float) $m[2];
            if ($lat >= -90 && $lat <= 90 && $lng >= -180 && $lng <= 180) {
                return 'https://maps.google.com/?q='.rawurlencode("{$lat},{$lng}");
            }
        }

        if (preg_match('#https?://[^\s]+#i', $address, $urlMatch)) {
            $parts = parse_url($urlMatch[0]);
            $host = strtolower((string) ($parts['host'] ?? ''));
            if ($host !== '' && preg_match('/(^|\.)(google\.[a-z.]+|goo\.gl|maps\.app\.goo\.gl)$/i', $host)) {
                return $urlMatch[0];
            }
        }

        if ($order->fulfillment_type === 'delivery') {
            return 'https://maps.google.com/?q='.rawurlencode($address);
        }

        return null;
    }

    private function formatFulfillmentLabel(CafeOrder $order, bool $isKm): string
    {
        $type = strtolower((string) ($order->fulfillment_type ?? ''));
        if ($type === 'delivery') {
            return $isKm ? 'ដឹកជញ្ជូន' : 'Delivery';
        }
        if ($type === 'dine_in') {
            $base = $isKm ? 'ញ៉ាំនៅហាង' : 'Dine-in';

            return filled($order->table_code)
                ? "{$base} (".($isKm ? 'តុ' : 'Table')." {$order->table_code})"
                : $base;
        }
        if ($type === 'pickup') {
            return $isKm ? 'មកយកផ្ទាល់' : 'Pickup';
        }

        return '';
    }

    /** @return array{sent: bool, error: ?string} */
    private function sendMessage(Shop $shop, string $chatId, string $text, ?array $replyMarkup = null): array
    {
        $token = $shop->decryptedCustomerBotToken();
        if (! $token) {
            return ['sent' => false, 'error' => 'Customer menu bot token is not configured.'];
        }

        $payload = [
            'chat_id' => trim($chatId),
            'text' => $text,
            'disable_web_page_preview' => true,
        ];
        if ($replyMarkup !== null) {
            $payload['reply_markup'] = $replyMarkup;
        }

        try {
            $response = Http::timeout(10)->post("https://api.telegram.org/bot{$token}/sendMessage", $payload);
        } catch (ConnectionException) {
            return ['sent' => false, 'error' => 'Could not connect to Telegram API.'];
        }

        if (! $response->successful() || ! $response->json('ok')) {
            return [
                'sent' => false,
                'error' => mb_substr((string) ($response->json('description') ?: 'Telegram rejected the message.'), 0, 240),
            ];
        }

        return ['sent' => true, 'error' => null];
    }

    public function resolvePublicMenuUrl(Shop $shop, string $menuBaseUrl): string
    {
        $candidates = [];
        foreach (explode(',', $menuBaseUrl) as $part) {
            $candidates[] = trim($part);
        }
        $fallback = (string) (config('app.frontend_url') ?: config('services.frontend.url') ?: config('app.url', ''));
        foreach (explode(',', $fallback) as $part) {
            $candidates[] = trim($part);
        }

        foreach ($candidates as $candidate) {
            if ($candidate === '' || ! preg_match('#^https?://#i', $candidate)) {
                continue;
            }
            $parts = parse_url($candidate);
            if (! is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
                continue;
            }
            $port = isset($parts['port']) ? ":{$parts['port']}" : '';
            $origin = "{$parts['scheme']}://{$parts['host']}{$port}";

            return "{$origin}/m/".rawurlencode($shop->slug);
        }

        return '';
    }
}
