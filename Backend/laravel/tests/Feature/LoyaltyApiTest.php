<?php

namespace Tests\Feature;

use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\LoyaltyVisit;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LoyaltyApiTest extends TestCase
{
    use RefreshDatabase;

    private function manager(): array
    {
        $user = User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);

        return [$user, $user->createToken('test')->plainTextToken];
    }

    private function cashier(): array
    {
        $user = User::query()->create([
            'name' => 'Cafe Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);

        return [$user, $user->createToken('test')->plainTextToken];
    }

    private function product(string $id, string $name, float $price): Product
    {
        return Product::query()->create([
            'id' => $id,
            'name' => $name,
            'category' => 'Coffee',
            'description' => '',
            'price' => $price,
            'image' => 'https://example.com/product.jpg',
            'available' => true,
        ]);
    }

    private function createCard(array $overrides = []): LoyaltyCard
    {
        return LoyaltyCard::query()->create([
            'name' => 'Sophea Customer',
            'phone' => '0987654321',
            'telegram_chat_id' => '5551234',
            'note' => null,
            ...$overrides,
        ]);
    }

    public function test_manager_can_manage_save_points_rules_and_cashiers_cannot(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $rulePayload = [
            'name' => 'Loyal customer',
            'requiredVisits' => 10,
            'requiredSpend' => 20,
            'rewardType' => 'percent_discount',
            'rewardPercent' => 10,
            'active' => true,
        ];

        $rule = $this->withToken($managerToken)
            ->postJson('/api/loyalty/rules', $rulePayload)
            ->assertCreated()
            ->assertJsonPath('name', 'Loyal customer')
            ->assertJsonPath('requiredVisits', 10)
            ->assertJsonPath('requiredSpend', 20)
            ->assertJsonPath('rewardType', 'percent_discount')
            ->assertJsonPath('rewardTitle', '10% discount')
            ->json();

        $this->withToken($managerToken)
            ->getJson('/api/loyalty/rules')
            ->assertOk()
            ->assertJsonCount(1, 'rules')
            ->assertJsonPath('rules.0.id', $rule['id']);

        $this->withToken($managerToken)
            ->putJson('/api/loyalty/rules/'.$rule['id'], [...$rulePayload, 'name' => 'Gold customer', 'rewardPercent' => 12])
            ->assertOk()
            ->assertJsonPath('name', 'Gold customer')
            ->assertJsonPath('rewardPercent', 12);

        $this->withToken($managerToken)
            ->postJson('/api/loyalty/rules', [...$rulePayload, 'requiredVisits' => 0, 'requiredSpend' => 0])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('requiredVisits');

        $this->withToken($managerToken)
            ->postJson('/api/loyalty/rules', [...$rulePayload, 'rewardType' => 'free_product', 'rewardProductId' => 'missing-product'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('rewardProductId');

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/rules')
            ->assertForbidden();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/rules', $rulePayload)
            ->assertForbidden();
        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/settings')
            ->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withToken($managerToken)
            ->deleteJson('/api/loyalty/rules/'.$rule['id'])
            ->assertOk();
        $this->assertSame(0, LoyaltyRule::query()->count());
    }

    public function test_cashier_can_create_a_save_points_card_and_look_it_up_by_qr_code_or_phone(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();

        $card = $this->withToken($cashierToken)
            ->postJson('/api/loyalty/cards', [
                'name' => 'Sophea Customer',
                'phone' => '098 765 4321',
                'telegramChatId' => '5551234',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Sophea Customer')
            ->assertJsonPath('totalVisits', 0)
            ->assertJsonPath('availableRewardCount', 0)
            ->json();
        $this->assertStringStartsWith('GD-', $card['code']);

        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/cards', ['name' => 'No phone'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('phone');

        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/cards/find?code='.urlencode('goodday-points:'.$card['code']))
            ->assertOk()
            ->assertJsonPath('id', $card['id'])
            ->assertJsonPath('code', $card['code']);

        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/cards/find?code='.urlencode('098 765 4321'))
            ->assertOk()
            ->assertJsonPath('id', $card['id']);

        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/cards/find?code=GD-NOPE')
            ->assertNotFound();

        $this->getJson('/api/loyalty/cards')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', $card['id']);

        $this->withToken($cashierToken)
            ->putJson('/api/loyalty/cards/'.$card['id'], ['name' => 'Changed', 'phone' => '0987654321'])
            ->assertForbidden();
        $this->withToken($cashierToken)
            ->deleteJson('/api/loyalty/cards/'.$card['id'])
            ->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withToken($managerToken)
            ->putJson('/api/loyalty/cards/'.$card['id'], [
                'name' => 'Sophea Updated',
                'phone' => '0987654321',
                'telegramChatId' => '@sophea_customer',
                'note' => 'Loves lattes',
            ])
            ->assertOk()
            ->assertJsonPath('name', 'Sophea Updated')
            ->assertJsonPath('telegramChatId', '@sophea_customer')
            ->assertJsonPath('note', 'Loves lattes');
    }

    public function test_recording_visits_accumulates_spending_and_issues_a_reward_when_the_rule_is_met(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        LoyaltyRule::query()->create([
            'name' => 'Loyal customer',
            'required_visits' => 2,
            'required_spend' => 20,
            'reward_type' => LoyaltyRule::REWARD_PERCENT,
            'reward_percent' => 10,
            'active' => true,
        ]);
        $this->withToken($managerToken)
            ->putJson('/api/loyalty/settings', ['botToken' => 'test-bot-token'])
            ->assertOk()
            ->assertJsonPath('botConfigured', true);
        $card = $this->createCard(['total_visits' => 0, 'total_spent' => 0, 'cycle_visits' => 0, 'cycle_spend' => 0]);
        Http::fake(['https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => []], 200)]);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/cards/'.$card->id.'/visits', ['amount' => 12])
            ->assertCreated()
            ->assertJsonCount(0, 'rewards')
            ->assertJsonPath('card.totalVisits', 1)
            ->assertJsonPath('card.totalSpent', 12)
            ->assertJsonPath('card.cycleVisits', 1);
        Http::assertNothingSent();

        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/cards/'.$card->id.'/visits', ['amount' => 10, 'note' => 'Morning latte'])
            ->assertCreated()
            ->assertJsonCount(1, 'rewards')
            ->assertJsonPath('rewards.0.title', '10% discount')
            ->assertJsonPath('rewards.0.status', 'available')
            ->assertJsonPath('card.totalVisits', 2)
            ->assertJsonPath('card.totalSpent', 22)
            ->assertJsonPath('card.cycleVisits', 0)
            ->assertJsonPath('card.cycleSpend', 0)
            ->assertJsonPath('card.availableRewardCount', 1);

        Http::assertSent(fn ($request) => $request['chat_id'] === '5551234'
            && str_contains($request['text'], '10% discount')
            && str_contains($request['text'], $card->code));
        $reward = LoyaltyReward::query()->firstOrFail();
        $this->assertNotNull($reward->notified_at);
        $this->assertSame(2, LoyaltyVisit::query()->count());
    }

    public function test_a_counter_order_applies_a_percent_reward_and_records_the_visit(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $this->product('latte', 'Oat latte', 5);
        $card = $this->createCard();
        $reward = LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => '10% discount',
            'type' => LoyaltyRule::REWARD_PERCENT,
            'percent' => 10,
            'source' => LoyaltyReward::SOURCE_SPECIAL_OFFER,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)->postJson('/api/shifts/open')->assertCreated();
        $order = $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'loyaltyRewardId' => $reward->id,
                'items' => [['id' => 'latte', 'quantity' => 4]],
            ])
            ->assertCreated()
            ->assertJsonPath('subtotal', 20)
            ->assertJsonPath('loyaltyDiscount', 2)
            ->assertJsonPath('loyaltyRewardLabel', '10% discount')
            ->assertJsonPath('tax', 1.8)
            ->assertJsonPath('total', 19.8)
            ->assertJsonPath('loyaltyCard.code', $card->code)
            ->assertJsonPath('loyaltyReward.title', '10% discount')
            ->json();

        $reward->refresh();
        $this->assertSame(LoyaltyReward::STATUS_USED, $reward->status);
        $this->assertSame($order['id'], $reward->order_id);
        $card->refresh();
        $this->assertSame(1, $card->total_visits);
        $this->assertSame(18.0, $card->total_spent);

        $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'loyaltyRewardId' => $reward->id,
                'items' => [['id' => 'latte', 'quantity' => 1]],
            ])
            ->assertUnprocessable();
        $this->assertSame(1, LoyaltyVisit::query()->count());

        $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => 'GD-UNKNOWN',
                'items' => [['id' => 'latte', 'quantity' => 1]],
            ])
            ->assertUnprocessable();
        $this->assertSame(1, LoyaltyVisit::query()->count());
    }

    public function test_a_free_product_reward_adds_a_zero_price_item_to_the_order(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $this->product('latte', 'Oat latte', 5);
        $cake = $this->product('cake', 'Lemon cake', 3.25);
        $card = $this->createCard();
        $reward = LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => 'Free Lemon cake',
            'type' => LoyaltyRule::REWARD_FREE_PRODUCT,
            'reward_product_id' => $cake->id,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)->postJson('/api/shifts/open')->assertCreated();
        $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'loyaltyRewardId' => $reward->id,
                'items' => [['id' => 'latte', 'quantity' => 1]],
            ])
            ->assertCreated()
            ->assertJsonPath('subtotal', 5)
            ->assertJsonPath('loyaltyDiscount', 0)
            ->assertJsonCount(2, 'items')
            ->assertJsonPath('items.1.name', 'Lemon cake')
            ->assertJsonPath('items.1.price', 0)
            ->assertJsonPath('items.1.originalPrice', 3.25)
            ->assertJsonPath('total', 5.5);

        $this->assertSame(LoyaltyReward::STATUS_USED, $reward->refresh()->status);
        $this->assertSame(1, LoyaltyVisit::query()->count());

        $cake->update(['available' => false]);
        $secondReward = LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => 'Free Lemon cake',
            'type' => LoyaltyRule::REWARD_FREE_PRODUCT,
            'reward_product_id' => $cake->id,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);
        $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'loyaltyRewardId' => $secondReward->id,
                'items' => [['id' => 'latte', 'quantity' => 1]],
            ])
            ->assertUnprocessable();
        $this->assertSame(LoyaltyReward::STATUS_AVAILABLE, $secondReward->refresh()->status);
    }

    public function test_manager_can_send_special_offers_to_selected_or_all_save_points_customers(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $this->withToken($managerToken)
            ->putJson('/api/loyalty/settings', ['botToken' => 'test-bot-token'])
            ->assertOk();
        $loyal = $this->createCard(['name' => 'Loyal', 'phone' => '0111111111', 'telegram_chat_id' => '111', 'total_visits' => 4, 'total_spent' => 40]);
        $regular = $this->createCard(['name' => 'Regular', 'phone' => '0222222222', 'telegram_chat_id' => '222', 'total_visits' => 2, 'total_spent' => 22]);
        $newcomer = $this->createCard(['name' => 'Newcomer', 'phone' => '0333333333', 'telegram_chat_id' => null, 'total_visits' => 0, 'total_spent' => 0]);
        Http::fake(['https://api.telegram.org/*' => Http::response(['ok' => true, 'result' => []], 200)]);

        $this->withToken($managerToken)
            ->postJson('/api/loyalty/campaigns/send', [
                'allWithPoints' => true,
                'message' => 'Songkran special for our favourite customers!',
                'rewardType' => 'percent_discount',
                'rewardPercent' => 15,
            ])
            ->assertOk()
            ->assertJsonPath('matched', 2)
            ->assertJsonPath('selected', 2)
            ->assertJsonPath('sent', 2)
            ->assertJsonPath('failed', 0)
            ->assertJsonPath('rewardsIssued', 2);

        Http::assertSentCount(2);
        Http::assertSent(fn ($request) => $request['chat_id'] === '111'
            && str_contains($request['text'], 'Songkran special')
            && str_contains($request['text'], '15% discount'));
        $this->assertSame(1, LoyaltyReward::query()->where('loyalty_card_id', $loyal->id)->count());
        $this->assertSame(1, LoyaltyReward::query()->where('loyalty_card_id', $regular->id)->count());
        $this->assertSame(0, LoyaltyReward::query()->where('loyalty_card_id', $newcomer->id)->count());
        $this->assertSame(LoyaltyReward::SOURCE_SPECIAL_OFFER, LoyaltyReward::query()->firstOrFail()->source);

        $this->withToken($managerToken)
            ->postJson('/api/loyalty/campaigns/send', [
                'cardIds' => [$newcomer->id],
                'message' => 'Welcome! Here is a little gift.',
            ])
            ->assertOk()
            ->assertJsonPath('matched', 1)
            ->assertJsonPath('sent', 0)
            ->assertJsonPath('failed', 1)
            ->assertJsonPath('rewardsIssued', 0);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/campaigns/send', ['allWithPoints' => true, 'message' => 'Not allowed'])
            ->assertForbidden();
    }

    public function test_admin_save_points_summary_reports_customers_visits_and_rewards(): void
    {
        [$manager, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $card = $this->createCard(['total_visits' => 3, 'total_spent' => 45, 'cycle_visits' => 1, 'cycle_spend' => 10]);
        LoyaltyVisit::query()->create([
            'loyalty_card_id' => $card->id,
            'amount' => 15,
            'recorded_by' => $manager->id,
            'visited_at' => now(),
        ]);
        LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => '10% discount',
            'type' => LoyaltyRule::REWARD_PERCENT,
            'percent' => 10,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);
        LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => 'Free drink',
            'type' => LoyaltyRule::REWARD_FREE_PRODUCT,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_USED,
            'issued_at' => now(),
            'used_at' => now(),
        ]);

        $summary = $this->withToken($managerToken)
            ->getJson('/api/loyalty/summary')
            ->assertOk()
            ->assertJsonPath('customerCount', 1)
            ->assertJsonPath('customersWithVisits', 1)
            ->assertJsonPath('totalVisits', 3)
            ->assertJsonPath('visitsToday', 1)
            ->assertJsonPath('spendToday', 15)
            ->assertJsonPath('totalSpent', 45)
            ->assertJsonPath('rewardsAvailable', 1)
            ->assertJsonPath('rewardsUsed', 1)
            ->assertJsonPath('topCustomers.0.id', $card->id)
            ->assertJsonPath('recentVisits.0.customerName', 'Sophea Customer')
            ->assertJsonPath('recentRewards.0.title', 'Free drink')
            ->json();
        $this->assertFalse($summary['botConfigured']);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)
            ->getJson('/api/loyalty/summary')
            ->assertForbidden();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/rewards/1/send')
            ->assertForbidden();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/rewards/1/void')
            ->assertForbidden();
    }

    public function test_deleting_an_order_reverses_the_save_points_visit_and_restores_the_reward(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();
        $this->product('latte', 'Oat latte', 5);
        $card = $this->createCard();
        $reward = LoyaltyReward::query()->create([
            'loyalty_card_id' => $card->id,
            'title' => '10% discount',
            'type' => LoyaltyRule::REWARD_PERCENT,
            'percent' => 10,
            'source' => LoyaltyReward::SOURCE_SPECIAL_OFFER,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)->postJson('/api/shifts/open')->assertCreated();
        $order = $this->withToken($cashierToken)
            ->postJson('/api/orders', [
                'orderType' => 'counter',
                'paymentMethod' => 'Cash',
                'loyaltyCardCode' => $card->code,
                'loyaltyRewardId' => $reward->id,
                'items' => [['id' => 'latte', 'quantity' => 2]],
            ])
            ->assertCreated()
            ->json();
        $this->assertSame(1, LoyaltyVisit::query()->count());
        $this->assertSame(LoyaltyReward::STATUS_USED, $reward->refresh()->status);

        $this->app['auth']->forgetGuards();
        $this->withToken($managerToken)
            ->deleteJson('/api/orders/'.$order['id'])
            ->assertOk();

        $this->assertSame(0, LoyaltyVisit::query()->count());
        $card->refresh();
        $this->assertSame(0, $card->total_visits);
        $this->assertSame(0.0, $card->total_spent);
        $reward->refresh();
        $this->assertSame(LoyaltyReward::STATUS_AVAILABLE, $reward->status);
        $this->assertNull($reward->used_at);
        $this->assertNull($reward->order_id);
    }

    public function test_staff_can_sync_telegram_chats_and_filter_save_points_cards(): void
    {
        [, $managerToken] = $this->manager();
        [, $cashierToken] = $this->cashier();

        $this->withToken($managerToken)
            ->putJson('/api/loyalty/settings', ['botToken' => 'test-bot-token'])
            ->assertOk()
            ->assertJsonPath('botConfigured', true);

        $cardByStart = $this->createCard(['name' => 'Start Link', 'phone' => '091111222', 'telegram_chat_id' => null, 'total_visits' => 5, 'total_spent' => 50]);
        $cardByContact = $this->createCard(['name' => 'Contact Link', 'phone' => '098765432', 'telegram_chat_id' => null, 'total_visits' => 1, 'total_spent' => 5]);
        LoyaltyReward::query()->create([
            'loyalty_card_id' => $cardByStart->id,
            'title' => '10% discount',
            'type' => LoyaltyRule::REWARD_PERCENT,
            'percent' => 10,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);

        $sendAttempts = 0;
        Http::fake(function ($request) use ($cardByStart, &$sendAttempts) {
            if (str_contains($request->url(), '/getUpdates')) {
                return Http::response([
                    'ok' => true,
                    'result' => [
                        ['update_id' => 1, 'message' => ['chat' => ['id' => 881001], 'text' => '/start '.$cardByStart->code]],
                        ['update_id' => 2, 'message' => ['chat' => ['id' => 882002], 'contact' => ['phone_number' => '+85598765432']]],
                    ],
                ], 200);
            }
            if (str_contains($request->url(), '/getMe')) {
                return Http::response([
                    'ok' => true,
                    'result' => ['username' => 'GooddayLoyaltyBot', 'first_name' => 'Goodday'],
                ], 200);
            }
            if (str_contains($request->url(), '/getWebhookInfo')) {
                return Http::response(['ok' => true, 'result' => ['url' => '']], 200);
            }
            if (str_contains($request->url(), '/sendMessage')) {
                $sendAttempts++;

                return Http::response([
                    'ok' => false,
                    'error_code' => 400,
                    'description' => 'Bad Request: chat not found',
                ], 400);
            }

            return Http::response(['ok' => true, 'result' => []], 200);
        });

        $this->app['auth']->forgetGuards();
        $this->withToken($cashierToken)
            ->postJson('/api/loyalty/telegram/sync')
            ->assertOk()
            ->assertJsonPath('linked', 2);

        $this->assertSame('881001', $cardByStart->refresh()->telegram_chat_id);
        $this->assertSame('882002', $cardByContact->refresh()->telegram_chat_id);

        $this->app['auth']->forgetGuards();
        $this->withToken($managerToken)
            ->getJson('/api/loyalty/cards?has_reward=1&sort=most_spent')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', $cardByStart->id);

        $this->withToken($managerToken)
            ->postJson('/api/loyalty/telegram/test')
            ->assertOk()
            ->assertJsonPath('botUsername', 'GooddayLoyaltyBot')
            ->assertJsonPath('webhookActive', false);

        $cardWithUsername = $this->createCard(['phone' => '099888777', 'telegram_chat_id' => '@Z3RoS3C']);
        $reward = LoyaltyReward::query()->create([
            'loyalty_card_id' => $cardWithUsername->id,
            'title' => 'Free IceLatte',
            'type' => LoyaltyRule::REWARD_FREE_PRODUCT,
            'source' => LoyaltyReward::SOURCE_RULE,
            'status' => LoyaltyReward::STATUS_AVAILABLE,
            'issued_at' => now(),
        ]);
        $this->withToken($managerToken)
            ->postJson('/api/loyalty/rewards/'.$reward->id.'/send')
            ->assertOk()
            ->assertJsonPath('sent', false);
        $this->assertSame(1, $sendAttempts);
        $this->assertStringContainsString('numeric Telegram chat ID', $reward->refresh()->notify_error);
    }
}
