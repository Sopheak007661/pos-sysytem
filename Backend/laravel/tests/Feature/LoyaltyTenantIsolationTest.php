<?php

namespace Tests\Feature;

use App\Models\CafeOrder;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyDispatchLog;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyTransaction;
use App\Models\Product;
use App\Models\Shop;
use App\Models\User;
use App\Services\LoyaltyTokenService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use LogicException;
use Tests\TestCase;

class LoyaltyTenantIsolationTest extends TestCase
{
    use RefreshDatabase;

    private function createShop(string $slug, string $name, bool $loyaltyEnabled = true): Shop
    {
        return Shop::query()->create([
            'slug' => $slug,
            'name' => $name,
            'plan' => Shop::PLAN_PRO,
            'status' => Shop::STATUS_ACTIVE,
            'loyalty_enabled' => $loyaltyEnabled,
            'telegram_bot_enabled' => true,
            'telegram_bot_token' => Crypt::encryptString("bot-token-{$slug}"),
            'telegram_bot_username' => "{$slug}_bot",
            'tax_rate' => 10,
            'exchange_rate' => 4000,
        ]);
    }

    private function createStaff(Shop $shop, string $role, string $email): array
    {
        $user = User::query()->create([
            'name' => ucfirst($role).' '.$shop->name,
            'email' => $email,
            'password' => 'secret123',
            'role' => $role,
            'shop_id' => $shop->id,
            'active' => true,
        ]);

        return [$user, $user->createToken('test')->plainTextToken];
    }

    private function createRule(Shop $shop): LoyaltyRule
    {
        return LoyaltyRule::withoutShopScope()->create([
            'shop_id' => $shop->id,
            'name' => 'Standard 10%',
            'required_visits' => 5,
            'required_spend' => 25,
            'reward_type' => LoyaltyRule::REWARD_PERCENT,
            'reward_percent' => 10,
            'active' => true,
        ]);
    }

    private function createCard(Shop $shop, array $overrides = []): LoyaltyCard
    {
        return LoyaltyCard::withoutShopScope()->create([
            'shop_id' => $shop->id,
            'name' => 'Alice Member',
            'phone' => '012345678',
            ...$overrides,
        ]);
    }

    private function createOrder(Shop $shop, User $user, LoyaltyCard $card): CafeOrder
    {
        return CafeOrder::withoutShopScope()->create([
            'id' => (string) Str::orderedUuid(),
            'shop_id' => $shop->id,
            'invoice' => 'INV-'.strtoupper(Str::random(6)),
            'user_id' => $user->id,
            'loyalty_card_id' => $card->id,
            'customer_name' => $card->name,
            'customer_phone' => $card->phone,
            'cashier_name' => $user->name,
            'payment_method' => 'Cash',
            'order_type' => 'counter',
            'source' => 'pos',
            'status' => 'Complete',
            'subtotal' => 10,
            'tax_rate' => 10,
            'tax' => 1,
            'total' => 11,
        ]);
    }

    public function test_manual_telegram_chat_id_entry_is_rejected_on_create_and_update(): void
    {
        $shopA = $this->createShop('shop-a', 'Shop A');
        [, $adminToken] = $this->createStaff($shopA, 'admin', 'admin-a@example.com');

        $this->withToken($adminToken)
            ->postJson('/api/loyalty/cards', [
                'name' => 'Customer',
                'phone' => '012111222',
                'telegramChatId' => '999888777',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('telegramChatId');

        $card = $this->withToken($adminToken)
            ->postJson('/api/loyalty/cards', [
                'name' => 'Customer',
                'phone' => '012111222',
            ])
            ->assertCreated()
            ->assertJsonPath('telegramLinked', false)
            ->assertJsonPath('telegramChatId', null)
            ->json();

        $this->assertNotEmpty($card['memberCode']);
        $this->assertNotEmpty($card['cardQrToken']);
        $this->assertNotEmpty($card['cardIssuedAt']);

        $this->withToken($adminToken)
            ->putJson('/api/loyalty/cards/'.$card['id'], [
                'name' => 'Customer Updated',
                'phone' => '012111222',
                'telegram_chat_id' => '999888777',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('telegramChatId');
    }

    public function test_shop_a_card_cannot_be_verified_credited_redeemed_viewed_or_bound_under_shop_b(): void
    {
        $shopA = $this->createShop('shop-a', 'Shop A');
        $shopB = $this->createShop('shop-b', 'Shop B');
        [$adminA, $tokenA] = $this->createStaff($shopA, 'admin', 'admin-a@example.com');
        [, $tokenB] = $this->createStaff($shopB, 'admin', 'admin-b@example.com');

        $this->createRule($shopA);
        $this->createRule($shopB);

        $cardA = $this->createCard($shopA, [
            'member_code' => 'GD-SHARED',
            'code' => 'GD-SHARED',
            'card_qr_token' => 'lc_shop_a_secret_token_000001',
            'phone' => '099000111',
            'points_balance' => 10,
        ]);

        // Shop B cannot verify Shop A card by QR token, member code, or phone
        $this->withToken($tokenB)
            ->postJson('/api/loyalty/cards/verify', ['code' => $cardA->card_qr_token])
            ->assertNotFound();
        $this->withToken($tokenB)
            ->getJson('/api/loyalty/cards/find?code='.urlencode($cardA->member_code))
            ->assertNotFound();
        $this->withToken($tokenB)
            ->postJson('/api/loyalty/cards/verify', ['phone' => $cardA->phone])
            ->assertNotFound();

        // Shop B cannot view, update, delete, credit, or redeem Shop A card
        $this->withToken($tokenB)->getJson('/api/loyalty/cards/'.$cardA->id)->assertNotFound();
        $this->withToken($tokenB)->putJson('/api/loyalty/cards/'.$cardA->id, ['name' => 'Hijack', 'phone' => '099000111'])->assertNotFound();
        $this->withToken($tokenB)->deleteJson('/api/loyalty/cards/'.$cardA->id)->assertNotFound();
        $this->withToken($tokenB)->postJson('/api/loyalty/cards/'.$cardA->id.'/visits', ['amount' => 15])->assertNotFound();
        $this->withToken($tokenB)->postJson('/api/loyalty/cards/'.$cardA->id.'/redeem', ['points' => 2])->assertNotFound();

        // Shop A bind token MUST be rejected when presented to Shop B webhook or resolver
        $tokens = app(LoyaltyTokenService::class);
        $bind = $tokens->createBindToken($shopA, $cardA, $adminA);
        $orderA = $this->createOrder($shopA, $adminA, $cardA);
        $rcpt = $tokens->createReceiptToken($shopA, $cardA, $orderA, $adminA);

        $this->withToken($tokenB)
            ->getJson('/api/loyalty/telegram/resolve/'.$bind['startParam'])
            ->assertForbidden();
        $this->withToken($tokenB)
            ->getJson('/api/loyalty/telegram/resolve/'.$rcpt['startParam'])
            ->assertForbidden();

        $this->postJson('/api/loyalty/telegram/webhook/'.$shopB->slug, [
            'message' => [
                'text' => '/start '.$bind['startParam'],
                'chat' => ['id' => 777123456, 'username' => 'attacker'],
            ],
        ])->assertForbidden();

        $this->assertNull($cardA->refresh()->telegram_chat_id);
        $this->assertSame(10, $cardA->points_balance);
        $this->assertSame(0, LoyaltyTransaction::withoutShopScope()->where('shop_id', $shopB->id)->count());

        // Shop A can successfully verify its own card & token
        $this->app['auth']->forgetGuards();
        $this->withToken($tokenA)
            ->postJson('/api/loyalty/cards/verify', ['code' => $cardA->card_qr_token])
            ->assertOk()
            ->assertJsonPath('verified', true)
            ->assertJsonPath('shopId', $shopA->id)
            ->assertJsonPath('card.id', $cardA->id);
    }

    public function test_composite_uniqueness_allows_same_member_code_phone_and_telegram_across_different_shops(): void
    {
        $shopA = $this->createShop('shop-a', 'Shop A');
        $shopB = $this->createShop('shop-b', 'Shop B');

        $cardA = $this->createCard($shopA, [
            'code' => 'GD-SAME01',
            'member_code' => 'GD-SAME01',
            'card_qr_token' => 'lc_same_token_0000000000000001',
            'phone' => '012999888',
            'telegram_chat_id' => '555666777',
        ]);

        $cardB = $this->createCard($shopB, [
            'code' => 'GD-SAME01',
            'member_code' => 'GD-SAME01',
            'card_qr_token' => 'lc_same_token_0000000000000001',
            'phone' => '012999888',
            'telegram_chat_id' => '555666777',
        ]);

        $this->assertNotSame($cardA->id, $cardB->id);
        $this->assertSame($shopA->id, $cardA->shop_id);
        $this->assertSame($shopB->id, $cardB->shop_id);

        // Duplicate phone within the SAME shop is rejected
        [, $tokenA] = $this->createStaff($shopA, 'admin', 'admin-a2@example.com');
        $this->withToken($tokenA)
            ->postJson('/api/loyalty/cards', [
                'name' => 'Duplicate In A',
                'phone' => '012999888',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('phone');
    }

    public function test_card_qr_dispatch_is_one_time_and_duplicate_send_or_repeat_order_is_blocked(): void
    {
        Http::fake(['https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => []], 200)]);

        $shop = $this->createShop('shop-a', 'Shop A');
        [$admin, $token] = $this->createStaff($shop, 'admin', 'admin@example.com');
        $card = $this->createCard($shop, ['telegram_chat_id' => '123456789']);

        // First-time print & send allowed once
        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/dispatch-card", ['channel' => 'print'])
            ->assertOk()
            ->assertJsonPath('allowed', true)
            ->assertJsonPath('status', 'printed');

        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/dispatch-card", ['channel' => 'telegram'])
            ->assertOk()
            ->assertJsonPath('allowed', true)
            ->assertJsonPath('status', 'sent');

        $card->refresh();
        $this->assertNotNull($card->card_issued_at);
        $this->assertNotNull($card->card_printed_at);
        $this->assertNotNull($card->card_sent_at);

        // Second send & print MUST be blocked (409) and recorded as blocked
        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/dispatch-card", ['channel' => 'telegram'])
            ->assertStatus(409)
            ->assertJsonPath('allowed', false)
            ->assertJsonPath('status', 'blocked');

        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/dispatch-card", ['channel' => 'print'])
            ->assertStatus(409)
            ->assertJsonPath('allowed', false)
            ->assertJsonPath('status', 'blocked');

        // Receipt dispatch MUST still work for repeat orders
        $order = $this->createOrder($shop, $admin, $card);
        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/dispatch-receipt", [
                'orderId' => $order->id,
                'channel' => 'telegram',
            ])
            ->assertOk()
            ->assertJsonPath('allowed', true)
            ->assertJsonPath('status', 'sent');

        $this->assertSame(
            2,
            LoyaltyDispatchLog::withoutShopScope()
                ->where('shop_id', $shop->id)
                ->where('loyalty_card_id', $card->id)
                ->where('status', LoyaltyDispatchLog::STATUS_BLOCKED)
                ->count()
        );
    }

    public function test_loyalty_transactions_are_immutable_and_recorded_on_earn_and_redeem(): void
    {
        $shop = $this->createShop('shop-a', 'Shop A');
        [, $token] = $this->createStaff($shop, 'admin', 'admin@example.com');
        $this->createRule($shop);
        $card = $this->createCard($shop);

        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/visits", [
                'amount' => 12.50,
                'clientRequestId' => 'earn_req_1',
            ])
            ->assertCreated()
            ->assertJsonPath('card.pointsBalance', 1)
            ->assertJsonPath('transaction.type', 'earn')
            ->assertJsonPath('transaction.pointsDelta', 1);

        $this->withToken($token)
            ->postJson("/api/loyalty/cards/{$card->id}/redeem", [
                'points' => 1,
                'clientRequestId' => 'redeem_req_1',
            ])
            ->assertCreated()
            ->assertJsonPath('card.pointsBalance', 0)
            ->assertJsonPath('transaction.type', 'redeem')
            ->assertJsonPath('transaction.pointsDelta', -1);

        $tx = LoyaltyTransaction::withoutShopScope()->where('shop_id', $shop->id)->firstOrFail();

        $this->expectException(LogicException::class);
        $tx->update(['note' => 'tampered']);
    }

    public function test_checkout_ignores_loyalty_card_when_shop_loyalty_enabled_is_false(): void
    {
        $shop = $this->createShop('shop-off', 'Shop Off', false);
        [, $cashierToken] = $this->createStaff($shop, 'cashier', 'cashier-off@example.com');
        $this->createRule($shop);
        $card = $this->createCard($shop, ['code' => 'GD-OFF123']);

        Product::withoutShopScope()->create([
            'id' => 'prod-off-1',
            'shop_id' => $shop->id,
            'name' => 'Espresso',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.00,
            'image' => 'https://example.com/coffee.jpg',
            'available' => true,
        ]);

        $this->withToken($cashierToken)->postJson('/api/shifts/open')->assertCreated();
        $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'items' => [['id' => 'prod-off-1', 'quantity' => 1]],
            ])
            ->assertCreated()
            ->assertJsonPath('subtotal', 4)
            ->assertJsonPath('loyaltyDiscount', 0)
            ->assertJsonPath('total', 4.4);

        $this->assertSame(0, $card->refresh()->total_visits);
        $this->assertSame(0, LoyaltyTransaction::withoutShopScope()->where('shop_id', $shop->id)->count());
    }
}
