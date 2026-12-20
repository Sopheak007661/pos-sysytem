<?php

namespace Tests\Feature;

use App\Models\CafeOrder;
use App\Models\CafeShift;
use App\Models\Category;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PosApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_health_endpoint_confirms_the_application_and_database_are_available(): void
    {
        $this->getJson('/api/health')
            ->assertOk()
            ->assertJsonPath('status', 'ok')
            ->assertJsonPath('app', config('app.name'))
            ->assertJsonPath('db', 'connected')
            ->assertJsonStructure(['timestamp']);
    }

    public function test_manager_can_sign_in_and_receive_a_sanctum_token(): void
    {
        User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);

        $login = $this->postJson('/api/login', [
            'email' => 'manager@example.com',
            'password' => 'secret123',
        ])->assertOk()
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email', 'role', 'active', 'profileImage']])
            ->assertJsonPath('user.role', 'admin');

        $this->withToken($login->json('token'))
            ->getJson('/api/bootstrap')
            ->assertOk()
            ->assertJsonPath('user.email', 'manager@example.com')
            ->assertJsonStructure(['dashboard' => ['todaySales', 'todayOrderCount', 'totalSales', 'totalOrderCount', 'lastSevenDays', 'bestSellers', 'salesByCategory'], 'settings']);
    }

    public function test_login_throttle_is_per_email_and_ip_with_an_ip_safety_limit(): void
    {
        User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);

        for ($attempt = 0; $attempt < 10; $attempt++) {
            $this->postJson('/api/login', [
                'email' => 'MANAGER@example.com',
                'password' => 'wrong-password',
            ])->assertUnprocessable();
        }

        $this->postJson('/api/login', [
            'email' => 'manager@example.com',
            'password' => 'secret123',
        ])->assertTooManyRequests();

        $this->postJson('/api/login', [
            'email' => 'cashier@example.com',
            'password' => 'secret123',
        ])->assertOk()
            ->assertJsonPath('user.role', 'cashier');
    }

    public function test_admin_dashboard_counts_orders_from_all_dates(): void
    {
        $manager = User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        CafeOrder::query()->create([
            'id' => 'older-order',
            'invoice' => 'GD-OLDER',
            'customer_name' => 'Customer',
            'customer_phone' => '',
            'cashier_name' => 'Cashier',
            'payment_method' => 'Cash',
            'order_type' => 'counter',
            'status' => 'Complete',
            'subtotal' => 1,
            'tax' => 0.1,
            'total' => 1.1,
        ]);
        DB::table('orders')->where('id', 'older-order')->update([
            'created_at' => now()->subDay(),
            'updated_at' => now()->subDay(),
        ]);

        $this->withToken($manager->createToken('test')->plainTextToken)
            ->getJson('/api/bootstrap')
            ->assertOk()
            ->assertJsonPath('dashboard.todayOrderCount', 0)
            ->assertJsonPath('dashboard.totalOrderCount', 1)
            ->assertJsonPath('dashboard.totalSales', 1.1);
    }

    public function test_manager_can_manage_own_profile_and_change_password_with_current_password(): void
    {
        Storage::fake('public');
        $manager = User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        $token = $manager->createToken('test')->plainTextToken;
        $profile = [
            'name' => 'Updated Manager',
            'email' => 'updated@example.com',
            'role' => 'cashier',
            'active' => false,
        ];

        $this->withToken($token)
            ->putJson('/api/profile', $profile)
            ->assertOk()
            ->assertJsonPath('name', 'Updated Manager')
            ->assertJsonPath('email', 'updated@example.com')
            ->assertJsonPath('role', 'admin')
            ->assertJsonPath('active', true)
            ->assertJsonMissingPath('password');

        $this->withToken($token)
            ->putJson('/api/profile', [
                ...$profile,
                'currentPassword' => 'incorrect',
                'password' => 'newsecret123',
                'password_confirmation' => 'newsecret123',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('currentPassword');

        $this->withToken($token)
            ->putJson('/api/profile', [
                ...$profile,
                'currentPassword' => 'secret123',
                'password' => 'newsecret123',
                'password_confirmation' => 'newsecret123',
            ])
            ->assertOk();

        $manager->refresh();
        $this->assertSame('admin', $manager->role);
        $this->assertTrue($manager->active);
        $this->assertTrue(Hash::check('newsecret123', $manager->password));

        $photo = $this->withToken($token)
            ->post('/api/profile/photo', ['profileImage' => UploadedFile::fake()->image('manager.png')])
            ->assertOk()
            ->assertJsonPath('role', 'admin')
            ->json('profileImage');
        $this->assertStringStartsWith('/storage/profiles/', $photo);
        $photoPath = str_replace('/storage/', '', $photo);
        Storage::disk('public')->assertExists($photoPath);

        $this->withToken($token)
            ->deleteJson('/api/profile/photo')
            ->assertOk()
            ->assertJsonPath('profileImage', null);
        Storage::disk('public')->assertMissing($photoPath);
    }

    public function test_cashier_can_upload_a_profile_picture_and_unsupported_files_are_rejected(): void
    {
        Storage::fake('public');
        $cashier = User::query()->create([
            'name' => 'Cafe Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);
        $token = $cashier->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/profile/photo', [
                'profileImage' => UploadedFile::fake()->create('notes.txt', 10, 'text/plain'),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('profileImage');

        $photo = $this->withToken($token)
            ->post('/api/profile/photo', ['profileImage' => UploadedFile::fake()->image('cashier.webp')])
            ->assertOk()
            ->assertJsonPath('role', 'cashier')
            ->json('profileImage');
        $this->assertStringStartsWith('/storage/profiles/', $photo);
        Storage::disk('public')->assertExists(str_replace('/storage/', '', $photo));
    }

    public function test_online_order_total_is_calculated_from_saved_product_prices(): void
    {
        Product::query()->create([
            'id' => 'latte',
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ]);

        $this->postJson('/api/orders', [
            'orderType' => 'online',
            'customerName' => 'Alex',
            'items' => [['id' => 'latte', 'quantity' => 2, 'price' => 0.01]],
        ])->assertCreated()
            ->assertJsonPath('subtotal', 9)
            ->assertJsonPath('tax', 0.9)
            ->assertJsonPath('total', 9.9)
            ->assertJsonPath('paymentMethod', 'Pay at cafe');
    }

    public function test_manager_can_manage_multiple_product_promotions_without_overlapping_discounts(): void
    {
        $manager = User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        $token = $manager->createToken('test')->plainTextToken;
        foreach (['latte', 'tea'] as $id) {
            Product::query()->create([
                'id' => $id,
                'name' => ucfirst($id),
                'category' => 'Drinks',
                'description' => '',
                'price' => 5,
                'image' => 'https://example.com/product.jpg',
                'available' => true,
            ]);
        }

        $promotion = $this->withToken($token)->postJson('/api/promotions', [
            'name' => 'Cafe Anniversary',
            'discountPercent' => 20,
            'active' => true,
            'productIds' => ['latte', 'tea'],
        ])->assertCreated()
            ->assertJsonPath('name', 'Cafe Anniversary')
            ->assertJsonPath('discountPercent', 20)
            ->assertJsonCount(2, 'products')
            ->json();

        $this->withToken($token)
            ->getJson('/api/promotions')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Cafe Anniversary');

        $this->getJson('/api/menu')
            ->assertOk()
            ->assertJsonPath('products.0.salePrice', 4)
            ->assertJsonPath('products.0.promotion.name', 'Cafe Anniversary');

        $promotionCsv = $this->withToken($token)->get('/api/exports/promotions')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('Cafe Anniversary', $promotionCsv);
        $this->assertStringContainsString('latte', $promotionCsv);

        $this->withToken($token)->postJson('/api/promotions', [
            'name' => 'Second Offer',
            'discountPercent' => 10,
            'active' => true,
            'productIds' => ['latte'],
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('productIds');

        $this->withToken($token)->putJson('/api/promotions/'.$promotion['id'], [
            'name' => 'Cafe Anniversary',
            'discountPercent' => 20,
            'active' => false,
            'productIds' => ['latte', 'tea'],
        ])->assertOk()
            ->assertJsonPath('active', false);

        $this->getJson('/api/menu')
            ->assertOk()
            ->assertJsonPath('products.0.salePrice', null);
    }

    public function test_cashiers_cannot_manage_promotions(): void
    {
        $cashier = User::query()->create([
            'name' => 'Cafe Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);
        $token = $cashier->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/promotions')
            ->assertForbidden();

        $this->withToken($token)
            ->postJson('/api/promotions', [])
            ->assertForbidden();
    }

    public function test_order_uses_server_calculated_promotion_price_and_stores_discount_snapshot(): void
    {
        $manager = User::query()->create([
            'name' => 'Cafe Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        Product::query()->create([
            'id' => 'latte',
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 5,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ]);
        $this->withToken($manager->createToken('test')->plainTextToken)
            ->postJson('/api/promotions', [
                'name' => 'Morning Special',
                'discountPercent' => 20,
                'active' => true,
                'productIds' => ['latte'],
            ])->assertCreated();

        $this->postJson('/api/orders', [
            'orderType' => 'online',
            'customerName' => 'Alex',
            'items' => [['id' => 'latte', 'quantity' => 2, 'price' => 0.01]],
        ])->assertCreated()
            ->assertJsonPath('subtotal', 8)
            ->assertJsonPath('tax', 0.8)
            ->assertJsonPath('total', 8.8)
            ->assertJsonPath('items.0.price', 4)
            ->assertJsonPath('items.0.originalPrice', 5)
            ->assertJsonPath('items.0.promotionName', 'Morning Special')
            ->assertJsonPath('items.0.discountPercent', 20);
    }

    public function test_counter_order_requires_a_shift_and_authentication(): void
    {
        Product::query()->create([
            'id' => 'latte',
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ]);

        $payload = [
            'orderType' => 'counter',
            'paymentMethod' => 'Cash',
            'items' => [['id' => 'latte', 'quantity' => 1]],
        ];

        $this->postJson('/api/orders', $payload)->assertUnauthorized();

        $cashier = User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);

        $token = $cashier->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/orders', $payload)
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Open a shift before completing orders.');

        $this->postJson('/api/shifts/open')->assertCreated();
        $this->postJson('/api/orders', $payload)
            ->assertCreated()
            ->assertJsonPath('total', 4.95)
            ->assertJsonPath('orderType', 'counter');
    }

    public function test_order_total_above_the_database_limit_is_rejected_without_creating_an_order(): void
    {
        Product::query()->create([
            'id' => 'high-price-item',
            'name' => 'High price item',
            'category' => 'Coffee',
            'description' => '',
            'price' => 60_000_000,
            'image' => 'https://example.com/item.jpg',
            'available' => true,
        ]);

        $this->postJson('/api/orders', [
            'orderType' => 'online',
            'customerName' => 'Edge case customer',
            'items' => [['id' => 'high-price-item', 'quantity' => 2]],
        ])->assertUnprocessable()
            ->assertJsonPath('message', 'This order exceeds the maximum supported sale amount.');

        $this->assertSame(0, CafeOrder::query()->count());
    }

    public function test_repeating_an_order_request_returns_the_existing_order_instead_of_creating_a_duplicate(): void
    {
        Product::query()->create([
            'id' => 'retry-safe-item',
            'name' => 'Retry safe item',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => 'https://example.com/item.jpg',
            'available' => true,
        ]);
        $payload = [
            'orderType' => 'online',
            'customerName' => 'Retry customer',
            'clientRequestId' => 'retry-request-123',
            'items' => [['id' => 'retry-safe-item', 'quantity' => 1]],
        ];

        $firstResponse = $this->postJson('/api/orders', $payload)->assertCreated();
        $invoice = $firstResponse->json('invoice');
        $this->postJson('/api/orders', $payload)
            ->assertOk()
            ->assertJsonPath('invoice', $invoice);
        $this->postJson('/api/orders', [...$payload, 'customerName' => 'Different customer'])
            ->assertConflict();

        $this->assertSame(1, CafeOrder::query()->count());
    }

    public function test_report_uses_the_cafe_timezone_for_the_selected_business_date(): void
    {
        config(['app.cafe_timezone' => 'Asia/Bangkok']);
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'timezone-manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        DB::table('orders')->insert([
            'id' => 'bangkok-business-day-order',
            'invoice' => 'GD-20261217-001',
            'user_id' => null,
            'shift_id' => null,
            'customer_name' => '',
            'customer_phone' => '',
            'cashier_name' => 'Online customer',
            'payment_method' => 'Pay at cafe',
            'order_type' => 'online',
            'status' => 'New',
            'subtotal' => 5,
            'tax' => 0.5,
            'total' => 5.5,
            'created_at' => '2026-12-16 18:30:00',
            'updated_at' => '2026-12-16 18:30:00',
        ]);

        $this->withToken($manager->createToken('test')->plainTextToken)
            ->getJson('/api/reports?date=2026-12-17')
            ->assertOk()
            ->assertJsonPath('orderCount', 1)
            ->assertJsonPath('sales', 5.5);
    }

    public function test_manager_can_create_products(): void
    {
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        $product = [
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ];
        Category::query()->create(['id' => 'coffee-category', 'name' => 'Coffee']);

        $this->withToken($manager->createToken('test')->plainTextToken)
            ->postJson('/api/products', $product)
            ->assertCreated()
            ->assertJsonPath('name', 'Oat latte');
    }

    public function test_manager_can_upload_and_replace_product_images(): void
    {
        Storage::fake('public');
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        Category::query()->create(['id' => 'coffee-category', 'name' => 'Coffee']);
        $token = $manager->createToken('test')->plainTextToken;

        $created = $this->withToken($token)->post('/api/products', [
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => UploadedFile::fake()->image('latte.jpg'),
            'available' => '1',
        ])->assertCreated();
        $createdPath = str_replace('/storage/', '', $created->json('image'));
        Storage::disk('public')->assertExists($createdPath);

        $updated = $this->post('/api/products/'.$created->json('id'), [
            '_method' => 'PUT',
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => UploadedFile::fake()->image('updated-latte.jpg'),
            'available' => '1',
        ])->assertOk();
        $updatedPath = str_replace('/storage/', '', $updated->json('image'));
        Storage::disk('public')->assertMissing($createdPath);
        Storage::disk('public')->assertExists($updatedPath);

        $this->putJson('/api/products/'.$created->json('id'), [
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'imageUrl' => 'https://example.com/latte.jpg',
            'available' => true,
        ])->assertOk()
            ->assertJsonPath('image', 'https://example.com/latte.jpg');
        Storage::disk('public')->assertMissing($updatedPath);
    }

    public function test_admin_can_manage_categories_with_images_and_category_names_follow_products(): void
    {
        Storage::fake('public');
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        $token = $manager->createToken('test')->plainTextToken;

        $created = $this->withToken($token)
            ->post('/api/categories', [
                'name' => 'Coffee',
                'image' => UploadedFile::fake()->image('coffee.png'),
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Coffee')
            ->assertJsonPath('productCount', 0);
        $imagePath = str_replace('/storage/', '', $created->json('image'));
        Storage::disk('public')->assertExists($imagePath);

        Product::query()->create([
            'id' => 'coffee-product',
            'name' => 'Latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 3,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ]);

        $this->putJson('/api/categories/'.$created->json('id'), [
            'name' => 'Hot drinks',
            'imageUrl' => 'https://example.com/hot-drinks.jpg',
        ])->assertOk()
            ->assertJsonPath('name', 'Hot drinks')
            ->assertJsonPath('image', 'https://example.com/hot-drinks.jpg')
            ->assertJsonPath('productCount', 1);
        Storage::disk('public')->assertMissing($imagePath);
        $this->assertSame('Hot drinks', Product::query()->findOrFail('coffee-product')->category);

        $this->deleteJson('/api/categories/'.$created->json('id'))
            ->assertUnprocessable();
        $this->postJson('/api/products', [
            'name' => 'Unmanaged category product',
            'category' => 'Unmanaged',
            'description' => '',
            'price' => 2,
            'image' => 'https://example.com/item.jpg',
            'available' => true,
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('category');

        $cashier = User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);
        $this->app['auth']->forgetGuards();
        $this->withToken($cashier->createToken('test')->plainTextToken)
            ->getJson('/api/categories')
            ->assertForbidden();
    }

    public function test_manager_can_filter_products_and_view_availability_totals(): void
    {
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        Category::query()->create(['id' => 'coffee-category', 'name' => 'Coffee']);
        Category::query()->create(['id' => 'tea-category', 'name' => 'Tea']);
        Product::query()->create([
            'id' => 'available-product',
            'name' => 'Available product',
            'category' => 'Coffee',
            'description' => '',
            'price' => 3,
            'image' => 'https://example.com/available.jpg',
            'available' => true,
        ]);
        Product::query()->create([
            'id' => 'sold-out-product',
            'name' => 'Sold-out product',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4,
            'image' => 'https://example.com/sold-out.jpg',
            'available' => false,
        ]);
        Product::query()->create([
            'id' => 'tea-product',
            'name' => 'Green tea',
            'category' => 'Tea',
            'description' => '',
            'price' => 2,
            'image' => 'https://example.com/tea.jpg',
            'available' => true,
        ]);
        $token = $manager->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->getJson('/api/products/summary')
            ->assertOk()
            ->assertExactJson([
                'total' => 3,
                'available' => 2,
                'soldOut' => 1,
                'categories' => [
                    ['category' => 'Coffee', 'total' => 2, 'available' => 1, 'soldOut' => 1],
                    ['category' => 'Tea', 'total' => 1, 'available' => 1, 'soldOut' => 0],
                ],
            ]);

        $this->getJson('/api/products?availability=available')
            ->assertOk()
            ->assertJsonPath('total', 2)
            ->assertJsonCount(2, 'data')
            ->assertJsonFragment(['id' => 'available-product']);

        $this->getJson('/api/products?availability=sold-out')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', 'sold-out-product');

        $this->getJson('/api/products?category=Tea')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.id', 'tea-product');

        $this->getJson('/api/products?availability=unknown')->assertUnprocessable();

        $teaCsv = $this->withToken($token)->get('/api/exports/products?category=Tea')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('Green tea', $teaCsv);
        $this->assertStringNotContainsString('Available product', $teaCsv);
    }

    public function test_admin_dashboard_groups_sales_by_product_category(): void
    {
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        Category::query()->create(['id' => 'coffee-category', 'name' => 'Coffee']);
        Category::query()->create(['id' => 'tea-category', 'name' => 'Tea']);
        foreach ([
            ['coffee-product', 'Latte', 'Coffee', 3],
            ['tea-product', 'Green tea', 'Tea', 2],
        ] as [$id, $name, $category, $price]) {
            Product::query()->create([
                'id' => $id,
                'name' => $name,
                'category' => $category,
                'description' => '',
                'price' => $price,
                'image' => "https://example.com/{$id}.jpg",
                'available' => true,
            ]);
        }

        $this->postJson('/api/orders', [
            'orderType' => 'online',
            'customerName' => 'Customer',
            'items' => [
                ['id' => 'coffee-product', 'quantity' => 2],
                ['id' => 'tea-product', 'quantity' => 1],
            ],
        ])->assertCreated();

        $this->withToken($manager->createToken('test')->plainTextToken)
            ->getJson('/api/bootstrap')
            ->assertOk()
            ->assertJsonPath('dashboard.salesByCategory.0.category', 'Coffee')
            ->assertJsonPath('dashboard.salesByCategory.0.quantity', 2)
            ->assertJsonPath('dashboard.salesByCategory.0.revenue', 6)
            ->assertJsonPath('dashboard.salesByCategory.1.category', 'Tea')
            ->assertJsonPath('dashboard.salesByCategory.1.quantity', 1)
            ->assertJsonPath('dashboard.salesByCategory.1.revenue', 2);
    }

    public function test_cashiers_cannot_create_products(): void
    {
        $cashier = User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);

        $this->withToken($cashier->createToken('test')->plainTextToken)
            ->postJson('/api/products', [
                'name' => 'Oat latte',
                'category' => 'Coffee',
                'description' => '',
                'price' => 4.50,
                'image' => 'https://example.com/latte.jpg',
                'available' => true,
            ])
            ->assertForbidden();

        $this->putJson('/api/profile', [
            'name' => 'Changed cashier',
            'email' => 'changed@example.com',
        ])->assertForbidden();

        $this->get('/api/exports/cashiers')->assertForbidden();
    }

    public function test_tables_return_ten_newest_records_first(): void
    {
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);

        for ($index = 1; $index <= 11; $index++) {
            $createdAt = now()->startOfDay()->addMinutes($index);
            Product::query()->create([
                'id' => "product-{$index}",
                'name' => "Product {$index}",
                'category' => 'Coffee',
                'description' => '',
                'price' => 1,
                'image' => 'https://example.com/product.jpg',
                'available' => true,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);
            DB::table('products')->where('id', "product-{$index}")->update(['created_at' => $createdAt]);
            User::query()->create([
                'name' => "Cashier {$index}",
                'email' => "cashier{$index}@example.com",
                'password' => 'secret123',
                'role' => 'cashier',
                'active' => true,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);
            DB::table('users')->where('email', "cashier{$index}@example.com")->update(['created_at' => $createdAt]);
            CafeOrder::query()->create([
                'id' => "order-{$index}",
                'invoice' => "GD-{$index}",
                'customer_name' => "Customer {$index}",
                'customer_phone' => '',
                'cashier_name' => 'Cashier',
                'payment_method' => 'Cash',
                'order_type' => 'counter',
                'status' => 'Complete',
                'subtotal' => 1,
                'tax' => 0.1,
                'total' => 1.1,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);
            DB::table('orders')->where('id', "order-{$index}")->update(['created_at' => $createdAt]);
        }

        $managerToken = $manager->createToken('test')->plainTextToken;
        $this->withToken($managerToken)
            ->getJson('/api/products?page=1')
            ->assertOk()
            ->assertJsonPath('per_page', 10)
            ->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.id', 'product-11')
            ->assertJsonStructure(['data' => ['*' => ['createdAt', 'updatedAt']]])
            ->assertJsonCount(10, 'data');

        $this->getJson('/api/cashiers?page=1')
            ->assertOk()
            ->assertJsonPath('per_page', 10)
            ->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.email', 'cashier11@example.com')
            ->assertJsonStructure(['data' => ['*' => ['createdAt', 'updatedAt']]])
            ->assertJsonCount(10, 'data');

        $this->getJson('/api/orders?page=1')
            ->assertOk()
            ->assertJsonPath('per_page', 10)
            ->assertJsonPath('total', 11)
            ->assertJsonPath('data.0.invoice', 'GD-11')
            ->assertJsonStructure(['data' => ['*' => ['updatedAt', 'userId']]])
            ->assertJsonCount(10, 'data');

        $this->withToken($managerToken)
            ->getJson('/api/bootstrap')
            ->assertOk()
            ->assertJsonPath('dashboard.totalOrderCount', 11);

        $this->getJson('/api/reports?date='.now()->toDateString().'&page=1')
            ->assertOk()
            ->assertJsonPath('orderCount', 11)
            ->assertJsonPath('orders.per_page', 10)
            ->assertJsonPath('orders.total', 11)
            ->assertJsonPath('orders.data.0.invoice', 'GD-11')
            ->assertJsonCount(10, 'orders.data');

        $productCsv = $this->withToken($managerToken)->get('/api/exports/products')
            ->assertOk()
            ->assertHeader('content-type', 'text/csv; charset=UTF-8')
            ->streamedContent();
        $this->assertStringContainsString('Product 1', $productCsv);
        $this->assertStringContainsString('Product 11', $productCsv);

        $cashierCsv = $this->withToken($managerToken)->get('/api/exports/cashiers')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('cashier1@example.com', $cashierCsv);
        $this->assertStringContainsString('cashier11@example.com', $cashierCsv);
        $this->assertStringNotContainsString('secret123', $cashierCsv);

        $orderCsv = $this->withToken($managerToken)->get('/api/exports/orders')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('GD-1', $orderCsv);
        $this->assertStringContainsString('GD-11', $orderCsv);

        $reportCsv = $this->withToken($managerToken)->get('/api/exports/reports?date='.now()->toDateString())
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('GD-1', $reportCsv);
        $this->assertStringContainsString('GD-11', $reportCsv);
    }

    public function test_cashiers_only_see_and_export_orders_created_today(): void
    {
        $cashier = User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);
        $today = now();
        $yesterday = $today->copy()->subDay();

        foreach ([
            ['older-order', 'GD-YESTERDAY', $yesterday],
            ['today-order', 'GD-TODAY', $today],
        ] as [$id, $invoice, $createdAt]) {
            CafeOrder::query()->create([
                'id' => $id,
                'invoice' => $invoice,
                'customer_name' => 'Customer',
                'customer_phone' => '',
                'cashier_name' => 'Cashier',
                'payment_method' => 'Cash',
                'order_type' => 'counter',
                'status' => 'Complete',
                'subtotal' => 1,
                'tax' => 0.1,
                'total' => 1.1,
            ]);
            DB::table('orders')->where('id', $id)->update([
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);
        }

        $token = $cashier->createToken('test')->plainTextToken;
        $this->withToken($token)
            ->getJson('/api/orders')
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.invoice', 'GD-TODAY');

        $this->withToken($token)
            ->getJson('/api/orders?search=GD-YESTERDAY')
            ->assertOk()
            ->assertJsonPath('total', 0)
            ->assertJsonCount(0, 'data');

        $orderCsv = $this->withToken($token)->get('/api/exports/orders')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('GD-TODAY', $orderCsv);
        $this->assertStringNotContainsString('GD-YESTERDAY', $orderCsv);
    }

    public function test_only_managers_can_edit_or_delete_orders_and_shift_totals_stay_accurate(): void
    {
        Product::query()->create([
            'id' => 'latte',
            'name' => 'Oat latte',
            'category' => 'Coffee',
            'description' => '',
            'price' => 4.50,
            'image' => 'https://example.com/latte.jpg',
            'available' => true,
        ]);
        Product::query()->create([
            'id' => 'cake',
            'name' => 'Lemon cake',
            'category' => 'Treats',
            'description' => '',
            'price' => 3.25,
            'image' => 'https://example.com/cake.jpg',
            'available' => true,
        ]);
        $manager = User::query()->create([
            'name' => 'Manager',
            'email' => 'manager@example.com',
            'password' => 'secret123',
            'role' => 'admin',
            'active' => true,
        ]);
        $shift = CafeShift::query()->create([
            'id' => 'closed-shift',
            'opened_at' => now()->subHour(),
            'closed_at' => now(),
            'order_count' => 1,
            'sales_total' => 4.95,
        ]);
        $order = CafeOrder::query()->create([
            'id' => 'order-edit',
            'invoice' => 'GD-EDIT',
            'shift_id' => $shift->id,
            'customer_name' => 'Alex',
            'customer_phone' => '111',
            'cashier_name' => 'Cashier',
            'payment_method' => 'Cash',
            'order_type' => 'counter',
            'status' => 'Complete',
            'subtotal' => 4.50,
            'tax' => 0.45,
            'total' => 4.95,
        ]);
        $item = OrderItem::query()->create([
            'order_id' => $order->id,
            'product_id' => 'latte',
            'name' => 'Oat latte',
            'price' => 4.50,
            'quantity' => 1,
        ]);
        $payload = [
            'customerName' => 'Jamie',
            'customerPhone' => '222',
            'paymentMethod' => 'Card',
            'items' => [['productId' => 'cake', 'existingItemId' => $item->id, 'quantity' => 2]],
        ];

        $managerToken = $manager->createToken('test')->plainTextToken;
        $this->withToken($managerToken)
            ->putJson("/api/orders/{$order->id}", $payload)
            ->assertOk()
            ->assertJsonPath('customerName', 'Jamie')
            ->assertJsonPath('paymentMethod', 'Card')
            ->assertJsonPath('subtotal', 6.5)
            ->assertJsonPath('tax', 0.65)
            ->assertJsonPath('total', 7.15)
            ->assertJsonPath('items.0.productId', 'cake')
            ->assertJsonPath('items.0.currentPrice', 3.25)
            ->assertJsonPath('items.0.orderId', $order->id)
            ->assertJsonStructure(['items' => ['*' => ['createdAt', 'updatedAt']]]);

        $orderCsv = $this->withToken($managerToken)->get('/api/exports/orders')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString('cake', $orderCsv);
        $this->assertStringContainsString('6.5', $orderCsv);

        $this->assertDatabaseHas('shifts', ['id' => $shift->id, 'order_count' => 1, 'sales_total' => 7.15]);
        $this->withToken($managerToken)
            ->deleteJson("/api/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('message', 'Order removed.');

        $this->assertDatabaseMissing('orders', ['id' => $order->id]);
        $this->assertDatabaseHas('shifts', ['id' => $shift->id, 'order_count' => 0, 'sales_total' => 0]);
    }

    public function test_cashiers_cannot_edit_or_delete_orders(): void
    {
        $cashier = User::query()->create([
            'name' => 'Cashier',
            'email' => 'cashier@example.com',
            'password' => 'secret123',
            'role' => 'cashier',
            'active' => true,
        ]);
        $order = CafeOrder::query()->create([
            'id' => 'protected-order',
            'invoice' => 'GD-PROTECTED',
            'customer_name' => 'Alex',
            'customer_phone' => '',
            'cashier_name' => 'Cashier',
            'payment_method' => 'Cash',
            'order_type' => 'counter',
            'status' => 'Complete',
            'subtotal' => 1,
            'tax' => 0.1,
            'total' => 1.1,
        ]);
        $token = $cashier->createToken('test')->plainTextToken;

        $this->withToken($token)
            ->putJson("/api/orders/{$order->id}", [
                'customerName' => 'Changed',
                'customerPhone' => '',
                'paymentMethod' => 'Cash',
                'items' => [['productId' => 'missing', 'quantity' => 1]],
            ])
            ->assertForbidden();

        $this->withToken($token)
            ->deleteJson("/api/orders/{$order->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('orders', ['id' => $order->id]);
    }
}
