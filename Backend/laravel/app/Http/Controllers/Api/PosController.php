<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\CafeShift;
use App\Models\Category;
use App\Models\LoyaltyCard;
use App\Models\LoyaltyReward;
use App\Models\LoyaltyRule;
use App\Models\OrderItem;
use App\Models\OrderOtp;
use App\Models\Product;
use App\Models\Shop;
use App\Models\Slide;
use App\Models\StockItem;
use App\Models\User;
use App\Services\ActivityLogger;
use App\Services\CustomerMenuBotService;
use App\Services\LoyaltyService;
use App\Services\OrderOtpService;
use App\Services\StockService;
use App\Services\TelegramDailyReportService;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Illuminate\Support\Facades\Schema;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PosController extends Controller
{
    public function menu(): JsonResponse
    {
        return response()->json([
            'products' => Product::query()
                ->with(['promotions' => fn ($query) => $query->where('active', true)])
                ->where('available', true)
                ->orderBy('category')
                ->orderBy('name')
                ->get()
                ->map(fn (Product $product) => $this->publicMenuProductData($product)),
            'categories' => Category::query()->withCount('products')->orderBy('name')->get()->map(
                fn (Category $category): array => [
                    'name' => $category->name,
                    'image' => $category->image && ! str_starts_with($category->image, 'http') ? '/storage/'.ltrim($category->image, '/') : $category->image,
                    'productCount' => $category->products_count,
                ]
            ),
            'settings' => [
                'taxRate' => $this->taxRate(),
                'exchangeRate' => $this->exchangeRate(),
            ],
        ]);
    }

    public function publicMenuBySlug(string $slug): JsonResponse
    {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'This shop menu is temporarily unavailable because its subscription expired.'
                    : 'This shop menu is currently suspended.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
                'shop' => $shop->toPublicArray(),
            ], 403);
        }

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop): JsonResponse {
            $products = Product::query()
                ->with(['promotions' => fn ($query) => $query->where('active', true)])
                ->where('available', true)
                ->orderBy('category')
                ->orderBy('name')
                ->get()
                ->map(fn (Product $product) => $this->publicMenuProductData($product));

            $categories = Category::query()->withCount('products')->orderBy('name')->get()->map(
                fn (Category $category): array => [
                    'name' => $category->name,
                    'image' => $category->image && ! str_starts_with($category->image, 'http') ? '/storage/'.ltrim($category->image, '/') : $category->image,
                    'productCount' => $category->products_count,
                ]
            );

            $slides = Slide::query()
                ->where('active', true)
                ->orderBy('sort_order')
                ->orderByDesc('created_at')
                ->get()
                ->map(fn (Slide $slide): array => [
                    'id' => $slide->id,
                    'title' => $slide->title,
                    'imageUrl' => $slide->image_url,
                    'linkUrl' => $slide->link_url,
                ]);

            return response()->json([
                'shop' => $shop->toPublicArray(),
                'allowOnlineOrder' => $shop->isPro() && (bool) $shop->allow_online_order,
                'requirePhoneOtp' => $shop->isPro() && (bool) $shop->require_phone_otp,
                'otpChannel' => $shop->isPro() ? ($shop->otp_channel ?: Shop::OTP_NONE) : Shop::OTP_NONE,
                'tableOrderingEnabled' => $shop->isPro(),
                'products' => $products,
                'categories' => $categories,
                'slides' => $slides,
                'settings' => [
                    'taxRate' => $this->taxRate(),
                    'exchangeRate' => $this->exchangeRate(),
                ],
            ]);
        });
    }

    public function publicOrderBySlug(Request $request, string $slug, OrderOtpService $otpService): JsonResponse
    {
        $shop = Shop::query()->where('slug', $slug)->first();
        if (! $shop) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        if (! $shop->isAccessible()) {
            $isExpired = $shop->isExpired();

            return response()->json([
                'message' => $isExpired
                    ? 'Online ordering is disabled because this shop subscription expired.'
                    : 'Online ordering is currently suspended for this shop.',
                'code' => $isExpired ? 'SHOP_EXPIRED' : 'SHOP_SUSPENDED',
            ], 403);
        }

        if (! $shop->isPro() || ! $shop->allow_online_order) {
            return response()->json([
                'message' => 'Online ordering is currently disabled for this shop. Please show your selection to the cashier.',
                'code' => 'ONLINE_ORDER_DISABLED',
            ], 403);
        }

        $data = $request->validate([
            'customerName' => ['required', 'string', 'max:120'],
            'customerPhone' => ['required', 'string', 'max:80'],
            'fulfillmentType' => ['nullable', Rule::in(['dine_in', 'pickup', 'delivery'])],
            'tableCode' => ['nullable', 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/'],
            'notes' => ['nullable', 'string', 'max:500'],
            'deliveryAddress' => ['required_if:fulfillmentType,delivery', 'nullable', 'string', 'max:500'],
            'latitude' => ['nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'numeric', 'between:-180,180'],
            'otpVerificationToken' => ['nullable', 'string', 'max:128'],
            'clientRequestId' => ['nullable', 'string', 'max:80', 'regex:/^[A-Za-z0-9_-]+$/'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'string'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:100'],
        ]);

        $fulfillmentType = $data['fulfillmentType'] ?? (filled($data['tableCode'] ?? null) ? 'dine_in' : 'pickup');
        $normalizedPhone = $otpService->normalizePhone((string) $data['customerPhone']);
        $digitCount = strlen(preg_replace('/[^0-9]/', '', $normalizedPhone) ?? '');
        if ($digitCount < 6 || $digitCount > 20) {
            return response()->json([
                'message' => 'Please enter a valid phone number.',
                'code' => 'INVALID_PHONE',
            ], 422);
        }

        return app(ShopContext::class)->runForShop((int) $shop->id, function () use ($shop, $data, $fulfillmentType, $normalizedPhone): JsonResponse {
            $newOnlineOrder = null;

            $response = DB::transaction(function () use ($shop, $data, $fulfillmentType, $normalizedPhone, &$newOnlineOrder): JsonResponse {
                if (filled($data['clientRequestId'] ?? null)) {
                    $existing = CafeOrder::query()
                        ->where('shop_id', $shop->id)
                        ->where('client_request_id', $data['clientRequestId'])
                        ->with(['items.product'])
                        ->first();
                    if ($existing) {
                        return response()->json($this->publicOrderConfirmation($existing, $shop), 200);
                    }
                }

                $phoneVerifiedAt = null;
                if ($shop->require_phone_otp) {
                    $rawToken = trim((string) ($data['otpVerificationToken'] ?? ''));
                    if ($rawToken === '') {
                        return response()->json([
                            'message' => 'Please verify your phone number with OTP before placing your order.',
                            'code' => 'OTP_VERIFICATION_REQUIRED',
                        ], 422);
                    }

                    $tokenHash = hash('sha256', $rawToken);
                    $otpRecord = OrderOtp::query()
                        ->where('shop_id', $shop->id)
                        ->where('phone', $normalizedPhone)
                        ->where('verification_token', $tokenHash)
                        ->whereNotNull('verified_at')
                        ->whereNull('used_at')
                        ->where('expires_at', '>', now())
                        ->lockForUpdate()
                        ->first();

                    if (! $otpRecord) {
                        return response()->json([
                            'message' => 'Phone verification expired or is invalid. Please verify your phone number again.',
                            'code' => 'OTP_TOKEN_INVALID',
                        ], 422);
                    }

                    $otpRecord->update(['used_at' => now()]);
                    $phoneVerifiedAt = $otpRecord->verified_at ?? now();
                }

                // Map obfuscated public menu IDs ('m-' + sha256) back to actual products inside this shop only.
                $availableProducts = Product::query()
                    ->with(['promotions' => fn ($query) => $query->where('active', true)])
                    ->where('available', true)
                    ->get();
                $productLookup = [];
                foreach ($availableProducts as $prod) {
                    $publicId = 'm-'.substr(hash('sha256', 'menu:'.$prod->id), 0, 16);
                    $productLookup[$publicId] = $prod;
                    $productLookup[$prod->id] = $prod;
                }

                $lineItems = [];
                $subtotal = 0.0;
                foreach ($data['items'] as $requestedItem) {
                    $product = $productLookup[$requestedItem['id']] ?? null;
                    if (! $product) {
                        abort(422, 'One or more selected menu items are currently unavailable.');
                    }
                    $qty = (int) $requestedItem['quantity'];
                    $pricing = $this->productPricing($product);
                    $subtotal += $pricing['salePrice'] * $qty;
                    $lineItems[] = [
                        'product_id' => $product->id,
                        'name' => $product->name,
                        'price' => $pricing['salePrice'],
                        'quantity' => $qty,
                        'original_price' => $pricing['originalPrice'],
                        'promotion_name' => $pricing['promotion']['name'] ?? null,
                        'discount_percent' => $pricing['promotion']['discountPercent'] ?? null,
                    ];
                }

                $subtotal = round($subtotal, 2);
                $taxRate = $this->taxRate();
                $tax = round($subtotal * $taxRate / 100, 2);
                $grandTotal = round($subtotal + $tax, 2);

                $createdAt = now();
                $invoice = $this->generateUniqueInvoice($shop, $createdAt);

                $tableCode = ($fulfillmentType === 'dine_in' && filled($data['tableCode'] ?? null))
                    ? strtoupper(trim((string) $data['tableCode']))
                    : null;
                $cashierLabel = match ($fulfillmentType) {
                    'dine_in' => $tableCode ? 'Table '.$tableCode : 'Dine-in online',
                    'delivery' => 'Delivery online',
                    default => 'Pickup online',
                };

                $deliveryAddress = ($fulfillmentType === 'delivery' && filled($data['deliveryAddress'] ?? null))
                    ? trim((string) $data['deliveryAddress'])
                    : null;
                $latitude = ($fulfillmentType === 'delivery' && isset($data['latitude']))
                    ? round((float) $data['latitude'], 7)
                    : null;
                $longitude = ($fulfillmentType === 'delivery' && isset($data['longitude']))
                    ? round((float) $data['longitude'], 7)
                    : null;
                if ($fulfillmentType === 'delivery' && ($latitude === null || $longitude === null) && $deliveryAddress !== null) {
                    if (preg_match('/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/', $deliveryAddress, $m)) {
                        $candLat = (float) $m[1];
                        $candLng = (float) $m[2];
                        if ($candLat >= -90 && $candLat <= 90 && $candLng >= -180 && $candLng <= 180) {
                            $latitude = round($candLat, 7);
                            $longitude = round($candLng, 7);
                        }
                    }
                }

                $order = CafeOrder::query()->create([
                    'id' => (string) Str::orderedUuid(),
                    'shop_id' => $shop->id,
                    'invoice' => $invoice,
                    'client_request_id' => $data['clientRequestId'] ?? null,
                    'customer_name' => trim($data['customerName']),
                    'customer_phone' => $normalizedPhone,
                    'cashier_name' => $cashierLabel,
                    'payment_method' => 'Pay at cafe',
                    'order_type' => 'online',
                    'source' => 'online',
                    'fulfillment_type' => $fulfillmentType,
                    'table_code' => $tableCode,
                    'customer_notes' => filled($data['notes'] ?? null) ? trim((string) $data['notes']) : null,
                    'delivery_address' => $deliveryAddress,
                    'latitude' => $latitude,
                    'longitude' => $longitude,
                    'phone_verified_at' => $phoneVerifiedAt,
                    'status' => 'pending',
                    'subtotal' => $subtotal,
                    'tax_rate' => $taxRate,
                    'tax' => $tax,
                    'total' => $grandTotal,
                ]);
                $order->items()->createMany($lineItems);
                app(StockService::class)->deductForOrder($shop, $order, $lineItems, null);
                $newOnlineOrder = $order->load('items');

                return response()->json($this->publicOrderConfirmation($newOnlineOrder, $shop), 201);
            });

            if ($newOnlineOrder instanceof CafeOrder) {
                try {
                    app(CustomerMenuBotService::class)->notifyShopNewOnlineOrder($shop, $newOnlineOrder);
                } catch (\Throwable $e) {
                    Log::warning('Failed to notify shop Telegram about new online order', [
                        'shop_id' => $shop->id,
                        'order_id' => $newOnlineOrder->id,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            return $response;
        });
    }

    public function publicOrderStatusBySlug(string $slug, string $invoice): JsonResponse
    {
        $shop = Shop::query()->where('slug', Str::lower($slug))->first();
        if (! $shop || ! $shop->isAccessible()) {
            return response()->json(['message' => 'Shop not found.'], 404);
        }

        $cleanInvoice = trim($invoice);
        if ($cleanInvoice === '' || mb_strlen($cleanInvoice) > 64) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        $this->markLateOnlineOrders((int) $shop->id);

        $order = CafeOrder::withoutShopScope()
            ->where('shop_id', $shop->id)
            ->where('order_type', 'online')
            ->where('invoice', $cleanInvoice)
            ->first();

        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        return response()->json([
            'invoice' => $order->invoice,
            'status' => $order->status,
            'fulfillmentType' => $order->fulfillment_type ?: ($order->table_code ? 'dine_in' : 'pickup'),
            'createdAt' => $order->created_at?->toISOString(),
            'updatedAt' => $order->updated_at?->toISOString(),
        ])->header('Cache-Control', 'no-store, private');
    }

    /** @return array<string, mixed> */
    private function publicOrderConfirmation(CafeOrder $order, Shop $shop): array
    {
        return [
            'invoice' => $order->invoice,
            'shopName' => $shop->name,
            'shopSlug' => $shop->slug,
            'source' => $order->source ?: 'online',
            'fulfillmentType' => $order->fulfillment_type ?: ($order->table_code ? 'dine_in' : 'pickup'),
            'customerName' => $order->customer_name,
            'customerPhone' => $order->customer_phone,
            'customerNotes' => $order->customer_notes,
            'deliveryAddress' => $order->delivery_address,
            'latitude' => $order->latitude === null ? null : (float) $order->latitude,
            'longitude' => $order->longitude === null ? null : (float) $order->longitude,
            'mapsUrl' => CustomerMenuBotService::resolveMapsUrl($order),
            'phoneVerified' => $order->phone_verified_at !== null,
            'tableCode' => $order->table_code,
            'status' => $order->status,
            'subtotal' => (float) $order->subtotal,
            'taxRate' => (float) ($order->tax_rate ?? 0),
            'tax' => (float) $order->tax,
            'total' => (float) $order->total,
            'createdAt' => $order->created_at?->toISOString(),
            'items' => $order->items->map(fn (OrderItem $item): array => [
                'name' => $item->name,
                'quantity' => (int) $item->quantity,
                'price' => (float) $item->price,
            ])->values(),
        ];
    }

    public function posMenu(): JsonResponse
    {
        return response()->json([
            'products' => Product::query()
                ->with(['promotions' => fn ($query) => $query->where('active', true)])
                ->where('available', true)
                ->orderBy('category')
                ->orderBy('name')
                ->get()
                ->map(fn (Product $product) => $this->productData($product)),
            'categories' => Category::query()->withCount('products')->orderBy('name')->get()->map(
                fn (Category $category): array => [
                    'id' => $category->id,
                    'name' => $category->name,
                    'image' => $category->image && ! str_starts_with($category->image, 'http') ? '/storage/'.ltrim($category->image, '/') : $category->image,
                    'productCount' => $category->products_count,
                ]
            ),
            'settings' => $this->settingsData(),
        ]);
    }

    public function bootstrap(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'user' => app(AuthController::class)->userData($user),
            'openShift' => $this->openShiftData($user),
            'settings' => $this->settingsData(),
            'dashboard' => $this->dashboardData($user),
            'categories' => Category::query()->withCount('products')->orderBy('name')->get()->map(
                fn (Category $category): array => [
                    'id' => $category->id,
                    'name' => $category->name,
                    'image' => $category->image && ! str_starts_with($category->image, 'http') ? '/storage/'.ltrim($category->image, '/') : $category->image,
                    'productCount' => $category->products_count,
                    'createdAt' => $category->created_at?->toISOString(),
                    'updatedAt' => $category->updated_at?->toISOString(),
                ]
            ),
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        $searchTerms = $this->searchTerms($request);
        $filters = $request->validate([
            'availability' => ['sometimes', 'nullable', Rule::in(['available', 'sold-out'])],
            'category' => ['sometimes', 'nullable', 'string', 'max:40'],
            'perPage' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:500'],
        ]);
        $availability = $filters['availability'] ?? null;
        $category = trim((string) ($filters['category'] ?? ''));
        $perPage = (int) ($filters['perPage'] ?? 10);
        $products = Product::query()
            ->with(['promotions' => fn ($query) => $query->where('active', true)])
            ->when($availability === 'available', fn ($query) => $query->where('available', true))
            ->when($availability === 'sold-out', fn ($query) => $query->where('available', false))
            ->when($category !== '', fn ($query) => $query->where('category', $category))
            ->when($searchTerms !== [], fn ($query) => $query->where(function ($query) use ($searchTerms) {
                foreach ($searchTerms as $term) {
                    $query->orWhere(fn ($matches) => $matches->where('name', 'like', "%{$term}%")
                        ->orWhere('category', 'like', "%{$term}%")
                        ->orWhere('description', 'like', "%{$term}%")
                        ->orWhere('barcode', 'like', "%{$term}%"));
                }
            }))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json($products->through(fn (Product $product) => $this->productData($product)));
    }

    public function productSummary(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $total = Product::query()->count();
        $available = Product::query()->where('available', true)->count();
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $categories = DB::table('categories')
            ->leftJoin('products', function ($join) use ($shopId) {
                $join->on('products.category', '=', 'categories.name')
                    ->when($shopId !== null, fn ($j) => $j->where('products.shop_id', '=', $shopId));
            })
            ->when($shopId !== null, fn ($q) => $q->where('categories.shop_id', $shopId))
            ->selectRaw('categories.name as category, count(products.id) as total, sum(case when products.available = 1 then 1 else 0 end) as available')
            ->groupBy('categories.id', 'categories.name')
            ->orderBy('categories.name')
            ->get()
            ->map(fn ($category): array => [
                'category' => $category->category,
                'total' => (int) $category->total,
                'available' => (int) $category->available,
                'soldOut' => (int) $category->total - (int) $category->available,
            ]);

        return response()->json([
            'total' => $total,
            'available' => $available,
            'soldOut' => $total - $available,
            'categories' => $categories,
        ]);
    }

    public function storeProduct(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $data = $this->validatedProduct($request);
        $data['image'] = $this->storeProductImage($request) ?? $data['imageUrl'];
        unset($data['imageUrl']);
        $data['id'] = (string) Str::orderedUuid();
        $product = Product::query()->create($data);

        return response()->json($this->productData($product), 201);
    }

    public function updateProduct(Request $request, string $productId): JsonResponse
    {
        $this->managerOnly($request);
        $product = Product::query()->findOrFail($productId);
        $data = $this->validatedProduct($request, $product);
        $oldImage = $product->image;
        $newImage = $this->storeProductImage($request) ?? ($data['imageUrl'] ?? $oldImage);
        unset($data['imageUrl']);
        $data['image'] = $newImage;
        $product->update($data);
        $this->deleteStoredProductImage($oldImage, $newImage);

        return response()->json($this->productData($product->refresh()));
    }

    public function deleteProduct(Request $request, string $productId): JsonResponse
    {
        $this->managerOnly($request);
        Product::query()->findOrFail($productId)->delete();

        return response()->json(['message' => 'Product removed.']);
    }

    public function storeOrder(Request $request): JsonResponse
    {
        $user = $request->user() ?? auth('sanctum')->user();
        if (! $user) {
            abort(401, 'Sign in is required to place orders.');
        }
        if (! $user->active) {
            abort(403, 'This account has been disabled. Please contact your cafe manager.');
        }
        if (! in_array($user->role, ['admin', 'cashier', 'super_admin'], true)) {
            abort(403, 'Only admin or cashier accounts can place orders.');
        }

        $shopId = $this->requireShopIdForStaff($request);
        $shop = Shop::query()->find($shopId);
        abort_unless($shop !== null, 403, 'Active shop not found.');

        $data = $request->validate([
            'orderType' => ['required', Rule::in(['online', 'counter'])],
            'customerName' => ['nullable', 'string', 'max:120'],
            'customerPhone' => ['nullable', 'string', 'max:80'],
            'paymentMethod' => ['required_if:orderType,counter', 'nullable', Rule::in(['Cash', 'Card', 'QR payment'])],
            'clientRequestId' => ['nullable', 'string', 'max:80', 'regex:/^[A-Za-z0-9_-]+$/'],
            'loyaltyCardCode' => ['nullable', 'string', 'max:80'],
            'loyaltyRewardId' => ['nullable', 'integer'],
            'sendCustomerBotInvoice' => ['sometimes', 'boolean'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'string'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:1000'],
        ]);

        if ($data['orderType'] === 'online' && blank($data['customerName'] ?? null)) {
            abort(422, 'Please enter your name so the cafe knows who to prepare the order for.');
        }

        $issuedRewards = collect();
        $createdOrder = null;
        try {
            $response = app(ShopContext::class)->runForShop($shopId, function () use ($data, $user, $shop, $shopId, &$issuedRewards, &$createdOrder): JsonResponse {
                return DB::transaction(function () use ($data, $user, $shop, $shopId, &$issuedRewards, &$createdOrder): JsonResponse {
                if (filled($data['clientRequestId'] ?? null)) {
                    $existingOrder = CafeOrder::query()
                        ->where('shop_id', $shopId)
                        ->where('client_request_id', $data['clientRequestId'])
                        ->with(['items.product', 'loyaltyCard', 'loyaltyReward'])
                        ->first();
                    if ($existingOrder) {
                        $sameRequestOwner = $data['orderType'] === 'online'
                            ? $existingOrder->order_type === 'online' && $existingOrder->customer_name === trim($data['customerName'] ?? '')
                            : $existingOrder->order_type === 'counter' && $existingOrder->user_id === $user?->id;
                        abort_unless($sameRequestOwner, 409, 'This order request was already used. Please start a new order.');

                        return response()->json($this->orderData($existingOrder), 200);
                    }
                }

            $shift = null;
            if ($data['orderType'] === 'counter') {
                $shift = CafeShift::query()
                    ->where('shop_id', $shopId)
                    ->where('opened_by', $user->id)
                    ->whereNull('closed_at')
                    ->lockForUpdate()
                    ->first();
                if (! $shift) {
                    abort(422, 'Open a shift before completing orders.');
                }
            }

            $lineItems = [];
            $subtotal = 0.0;
            $productIds = collect($data['items'])->pluck('id')->unique()->sort()->values();
            $products = Product::query()
                ->with(['promotions' => fn ($query) => $query->where('active', true)])
                ->whereKey($productIds)
                ->orderBy('id')
                ->lockForUpdate()
                ->get()
                ->keyBy('id');
            foreach ($data['items'] as $requestedItem) {
                $product = $products->get($requestedItem['id']);
                if (! $product || ! $product->available) {
                    abort(422, "Product {$requestedItem['id']} is unavailable.");
                }

                $quantity = (int) $requestedItem['quantity'];
                $pricing = $this->productPricing($product);
                $price = $pricing['salePrice'];
                $subtotal += $price * $quantity;
                $lineItems[] = [
                    'product_id' => $product->id,
                    'name' => $product->name,
                    'price' => $price,
                    'quantity' => $quantity,
                    'original_price' => $pricing['originalPrice'],
                    'promotion_name' => $pricing['promotion']['name'] ?? null,
                    'discount_percent' => $pricing['promotion']['discountPercent'] ?? null,
                ];
            }

            $subtotal = round($subtotal, 2);
            [$loyaltyCard, $loyaltyReward, $loyaltyDiscount, $loyaltyRewardLabel, $freeLineItem] = $this->resolveLoyalty($data, $subtotal);
            if ($freeLineItem !== null) {
                $lineItems[] = $freeLineItem;
            }
            $taxable = round(max(0, $subtotal - $loyaltyDiscount), 2);
            $taxRate = $this->taxRate();
            $tax = round($taxable * $taxRate / 100, 2);
            $grandTotal = round($taxable + $tax, 2);
            $maximumSaleAmount = 99_999_999.99;
            if ($subtotal > $maximumSaleAmount || $tax > $maximumSaleAmount || $grandTotal > $maximumSaleAmount) {
                abort(422, 'This order exceeds the maximum supported sale amount.');
            }

            DB::table('settings')->insertOrIgnore([
                'key' => 'orderInvoiceLock',
                'value' => '1',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('settings')->where('key', 'orderInvoiceLock')->lockForUpdate()->first();

            $createdAt = now();
            $invoice = $this->generateUniqueInvoice($shop, $createdAt);

            $order = CafeOrder::query()->create([
                'id' => (string) Str::orderedUuid(),
                'shop_id' => $shopId,
                'invoice' => $invoice,
                'client_request_id' => $data['clientRequestId'] ?? null,
                'user_id' => $data['orderType'] === 'counter' ? $user?->id : null,
                'shift_id' => $shift?->id,
                'loyalty_card_id' => $loyaltyCard?->id,
                'loyalty_reward_id' => $loyaltyReward?->id,
                'loyalty_discount' => $loyaltyDiscount,
                'loyalty_reward_label' => $loyaltyRewardLabel,
                'customer_name' => trim($data['customerName'] ?? '') ?: ($loyaltyCard?->name ?? ''),
                'customer_phone' => trim($data['customerPhone'] ?? '') ?: ($loyaltyCard?->phone ?? ''),
                'cashier_name' => $data['orderType'] === 'online' ? 'Online customer' : $user->name,
                'payment_method' => $data['orderType'] === 'online' ? 'Pay at cafe' : $data['paymentMethod'],
                'order_type' => $data['orderType'],
                'source' => $data['orderType'] === 'online' ? 'online' : 'pos',
                'status' => $data['orderType'] === 'online' ? 'New' : 'Complete',
                'subtotal' => $subtotal,
                'tax_rate' => $taxRate,
                'tax' => $tax,
                'total' => $grandTotal,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);

            foreach ($lineItems as $lineItem) {
                OrderItem::query()->create(['order_id' => $order->id, ...$lineItem]);
            }

            $lowStockAlerts = $shop
                ? app(StockService::class)->deductForOrder($shop, $order, $lineItems, $user)
                : [];

            if ($loyaltyReward) {
                $loyaltyReward->update([
                    'status' => LoyaltyReward::STATUS_USED,
                    'used_at' => now(),
                    'order_id' => $order->id,
                ]);
            }
            if ($loyaltyCard) {
                $issuedRewards = app(LoyaltyService::class)->recordVisit($loyaltyCard, $taxable, $user, $order, null, (bool) $loyaltyReward)['rewards'];
            }

            $createdOrder = $order->load(['items.product', 'loyaltyCard', 'loyaltyReward']);

            return response()->json([
                ...$this->orderData($createdOrder),
                'earnedLoyaltyRewards' => $issuedRewards->map(fn (LoyaltyReward $reward): array => [
                    'id' => $reward->id,
                    'title' => $reward->title,
                ])->values()->all(),
                'lowStockAlerts' => $lowStockAlerts,
            ], 201);
                });
            });

            if (
                $createdOrder
                && $data['orderType'] === 'counter'
                && ! empty($data['sendCustomerBotInvoice'])
                && filled($data['customerPhone'] ?? null)
            ) {
                $invoiceResult = [
                    'sent' => false,
                    'matched' => false,
                    'error' => null,
                ];
                try {
                    $invoiceResult = app(ShopContext::class)->runForShop($shopId, function () use ($shop, $createdOrder, $data, $request): array {
                        return app(CustomerMenuBotService::class)->sendInvoiceByPhone(
                            $shop,
                            $createdOrder,
                            (string) $data['customerPhone'],
                            TelegramDailyReportService::resolveLanguage($request),
                        );
                    });
                } catch (\Throwable $error) {
                    Log::warning('Customer bot invoice dispatch failed after order creation.', [
                        'shop_id' => $shopId,
                        'order_id' => $createdOrder->id,
                        'error' => $error->getMessage(),
                    ]);
                    $invoiceResult['error'] = 'Could not deliver invoice to the customer Telegram bot.';
                }
                $payload = $response->getData(true);
                $payload['customerBotInvoice'] = $invoiceResult;
                $response->setData($payload);
            }
        } catch (QueryException $error) {
            $sqlState = (string) ($error->errorInfo[0] ?? '');
            $driverCode = (int) ($error->errorInfo[1] ?? 0);
            $isDuplicate = $sqlState === '23000' || $sqlState === '23505' || $driverCode === 1062;
            if (! $isDuplicate) {
                throw $error;
            }
            if (filled($data['clientRequestId'] ?? null)) {
                $existingOrder = app(ShopContext::class)->runForShop($shopId, function () use ($shopId, $data): ?CafeOrder {
                    return CafeOrder::query()
                        ->where('shop_id', $shopId)
                        ->where('client_request_id', $data['clientRequestId'])
                        ->with(['items.product', 'loyaltyCard', 'loyaltyReward'])
                        ->first();
                });
                if ($existingOrder) {
                    $sameRequestOwner = $data['orderType'] === 'online'
                        ? $existingOrder->order_type === 'online' && $existingOrder->customer_name === trim($data['customerName'] ?? '')
                        : $existingOrder->order_type === 'counter' && $existingOrder->user_id === $user?->id;
                    abort_unless($sameRequestOwner, 409, 'This order request was already used. Please start a new order.');

                    return response()->json($this->orderData($existingOrder), 200);
                }
            }

            abort(409, 'Could not complete order due to a duplicate invoice or request ID. Please try again.');
        }
        if ($issuedRewards->isNotEmpty()) {
            app(LoyaltyService::class)->notifyRewards($issuedRewards);
        }

        return $response;
    }

    public function orders(Request $request): JsonResponse
    {
        $shopId = $this->requireShopIdForStaff($request);
        $this->markLateOnlineOrders($shopId);
        $isManager = in_array($request->user()?->role, ['admin', 'super_admin'], true);
        $searchTerms = $this->searchTerms($request);
        [$todayStart, $tomorrowStart] = app(CafeTime::class)->utcBoundsForDate();
        $orders = CafeOrder::query()
            ->where('shop_id', $shopId)
            ->when(! $isManager, fn ($query) => $query
                ->where('created_at', '>=', $todayStart)
                ->where('created_at', '<', $tomorrowStart))
            ->with(['items.product', 'loyaltyCard', 'loyaltyReward'])
            ->when($searchTerms !== [], fn ($query) => $query->where(function ($query) use ($searchTerms) {
                foreach ($searchTerms as $term) {
                    $query->orWhere(fn ($matches) => $matches->where('invoice', 'like', "%{$term}%")
                        ->orWhere('customer_name', 'like', "%{$term}%")
                        ->orWhere('cashier_name', 'like', "%{$term}%")
                        ->orWhere('status', 'like', "%{$term}%"));
                }
            }))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(10);

        return response()->json($orders->through(fn (CafeOrder $order) => $this->orderData($order)));
    }

    public function onlineOrderDashboard(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $filters = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'all_time' => ['sometimes', 'boolean'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $allTime = (bool) ($filters['all_time'] ?? false);
        $date = $allTime ? null : ($filters['date'] ?? now(config('app.cafe_timezone', 'Asia/Bangkok'))->toDateString());
        $dateBounds = $date ? app(CafeTime::class)->utcBoundsForDate($date) : null;
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $this->markLateOnlineOrders($shopId);
        $onlineOrders = CafeOrder::query()->where('order_type', 'online')
            ->when($dateBounds, fn ($query) => $query->where('created_at', '>=', $dateBounds[0])->where('created_at', '<', $dateBounds[1]));
        $onlineItems = DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->where('orders.order_type', 'online')
            ->when($shopId !== null, fn ($query) => $query->where('orders.shop_id', $shopId))
            ->when($dateBounds, fn ($query) => $query->where('orders.created_at', '>=', $dateBounds[0])->where('orders.created_at', '<', $dateBounds[1]));
        $products = (clone $onlineItems)
            ->select('order_items.product_id', 'order_items.name as product_name')
            ->selectRaw('sum(order_items.quantity) as quantity, sum(order_items.price * order_items.quantity) as sales_total')
            ->groupBy('order_items.product_id', 'order_items.name')
            ->orderByDesc('quantity')
            ->get()
            ->map(fn ($product): array => [
                'productId' => $product->product_id,
                'productName' => $product->product_name,
                'quantity' => (int) $product->quantity,
                'salesTotal' => (float) $product->sales_total,
            ]);
        $orders = (clone $onlineOrders)->with('items.product')->orderByDesc('created_at')->orderByDesc('id')->paginate(10);

        return response()->json([
            'date' => $date,
            'allTime' => $allTime,
            'orderCount' => (clone $onlineOrders)->count(),
            'productsSold' => (int) (clone $onlineItems)->sum('order_items.quantity'),
            'salesTotal' => (float) (clone $onlineOrders)->sum('total'),
            'products' => $products,
            'orders' => $orders->through(fn (CafeOrder $order) => $this->orderData($order)),
        ]);
    }

    /** @return array{startDate: string, endDate: string, label: string, bounds: array{0: \Carbon\CarbonImmutable, 1: \Carbon\CarbonImmutable}}|null */
    private function resolveDateRange(Request $request, bool $required = false): ?array
    {
        $filters = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'endDate' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $startDate = $filters['startDate'] ?? $filters['date'] ?? null;
        $endDate = $filters['endDate'] ?? $filters['date'] ?? $startDate;

        if ($startDate === null) {
            if ($required) {
                $today = now(config('app.cafe_timezone', 'Asia/Bangkok'))->format('Y-m-d');
                $startDate = $today;
                $endDate = $today;
            } else {
                return null;
            }
        }

        if ($endDate === null) {
            $endDate = $startDate;
        }
        if ($startDate > $endDate) {
            [$startDate, $endDate] = [$endDate, $startDate];
        }

        return [
            'startDate' => $startDate,
            'endDate' => $endDate,
            'label' => $startDate === $endDate ? $startDate : "{$startDate} → {$endDate}",
            'bounds' => app(CafeTime::class)->utcBoundsForDateRange($startDate, $endDate),
        ];
    }

    public function shifts(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $range = $this->resolveDateRange($request, false);
        $dateBounds = $range['bounds'] ?? null;
        $searchTerms = $this->searchTerms($request);

        $baseQuery = CafeShift::query()
            ->whereHas('orders')
            ->when($dateBounds !== null, fn ($query) => $query
                ->where('opened_at', '>=', $dateBounds[0])
                ->where('opened_at', '<', $dateBounds[1]))
            ->when($searchTerms !== [], fn ($query) => $query->where(function ($query) use ($searchTerms) {
                foreach ($searchTerms as $term) {
                    $query->orWhere(fn ($matches) => $matches
                        ->whereHas('openedByUser', fn ($users) => $users->where('name', 'like', "%{$term}%"))
                        ->orWhereHas('orders', fn ($orders) => $orders->where('cashier_name', 'like', "%{$term}%")
                            ->orWhere('invoice', 'like', "%{$term}%")));
                }
            }));

        $matchingShiftIds = (clone $baseQuery)->select('id');
        $shiftCount = (clone $baseQuery)->count();
        $summaryOrders = CafeOrder::query()->whereIn('shift_id', $matchingShiftIds);
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $summaryItemsSold = (int) DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
            ->whereIn('orders.shift_id', $matchingShiftIds)
            ->sum('order_items.quantity');

        $summary = [
            'shiftCount' => $shiftCount,
            'orderCount' => (clone $summaryOrders)->count(),
            'itemsSold' => $summaryItemsSold,
            'salesTotal' => (float) (clone $summaryOrders)->sum('total'),
            'cashSales' => (float) (clone $summaryOrders)->where('payment_method', 'Cash')->sum('total'),
            'qrSales' => (float) (clone $summaryOrders)->where('payment_method', 'QR payment')->sum('total'),
            'cardSales' => (float) (clone $summaryOrders)->where('payment_method', 'Card')->sum('total'),
            'cardQrSales' => (float) (clone $summaryOrders)->whereIn('payment_method', ['Card', 'QR payment'])->sum('total'),
        ];

        $shifts = (clone $baseQuery)
            ->with('openedByUser')
            ->with(['orders' => fn ($query) => $query->with('items.product')->orderBy('created_at')])
            ->orderByDesc('opened_at')
            ->paginate(10);

        $payload = $shifts->through(function (CafeShift $shift): array {
            $orders = $shift->orders;

            return [
                ...$this->shiftData($shift),
                'orderCount' => $orders->count(),
                'salesTotal' => (float) $orders->sum('total'),
                'orders' => $orders->map(fn (CafeOrder $order) => $this->orderData($order))->values(),
            ];
        })->toArray();

        $payload['summary'] = $summary;
        $payload['startDate'] = $range['startDate'] ?? null;
        $payload['endDate'] = $range['endDate'] ?? null;

        return response()->json($payload);
    }

    public function dailyShiftSales(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $range = $this->resolveDateRange($request, true);
        [$rangeStart, $rangeEndExclusive] = $range['bounds'];
        $dailyOrders = CafeOrder::query()
            ->where('created_at', '>=', $rangeStart)
            ->where('created_at', '<', $rangeEndExclusive)
            ->where('order_type', 'counter');
        $totals = (clone $dailyOrders)
            ->selectRaw('count(*) as invoice_count, coalesce(sum(total), 0) as sales_total')
            ->first();
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $products = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
            ->where('orders.created_at', '>=', $rangeStart)
            ->where('orders.created_at', '<', $rangeEndExclusive)
            ->where('orders.order_type', 'counter')
            ->select('order_items.product_id', 'order_items.name as product_name')
            ->selectRaw('sum(order_items.quantity) as quantity, sum(order_items.price * order_items.quantity) as sales_total')
            ->groupBy('order_items.product_id', 'order_items.name')
            ->orderBy('order_items.name')
            ->get()
            ->map(fn ($product): array => [
                'productId' => $product->product_id,
                'productName' => $product->product_name,
                'quantity' => (int) $product->quantity,
                'salesTotal' => (float) $product->sales_total,
            ]);
        $orders = (clone $dailyOrders)
            ->with(['items.product', 'loyaltyCard', 'loyaltyReward'])
            ->orderBy('created_at')
            ->orderBy('id')
            ->paginate(5);

        return response()->json([
            'date' => $range['label'],
            'startDate' => $range['startDate'],
            'endDate' => $range['endDate'],
            'invoiceCount' => (int) $totals->invoice_count,
            'salesTotal' => (float) $totals->sales_total,
            'productSalesTotal' => (float) $products->sum('salesTotal'),
            'products' => $products,
            'orders' => $orders->through(fn (CafeOrder $order) => $this->orderData($order)),
        ]);
    }

    public function cashiers(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $searchTerms = $this->searchTerms($request);
        $cashiers = User::query()
            ->where('role', 'cashier')
            ->where('shop_id', $shopId)
            ->when($searchTerms !== [], fn ($query) => $query->where(function ($query) use ($searchTerms) {
                foreach ($searchTerms as $term) {
                    $query->orWhere(fn ($matches) => $matches->where('name', 'like', "%{$term}%")
                        ->orWhere('email', 'like', "%{$term}%"));
                }
            }))
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(10);

        return response()->json($cashiers->through(fn (User $cashier) => [
            ...app(AuthController::class)->userData($cashier),
            'createdAt' => $cashier->created_at?->toISOString(),
            'updatedAt' => $cashier->updated_at?->toISOString(),
        ]));
    }

    public function report(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $range = $this->resolveDateRange($request, true);
        [$rangeStart, $rangeEndExclusive] = $range['bounds'];
        $orders = CafeOrder::query()
            ->where('created_at', '>=', $rangeStart)
            ->where('created_at', '<', $rangeEndExclusive);
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $reportItems = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
            ->where('orders.created_at', '>=', $rangeStart)
            ->where('orders.created_at', '<', $rangeEndExclusive);
        $discounts = (clone $reportItems)->selectRaw('coalesce(sum(case when coalesce(order_items.original_price, order_items.price) > order_items.price then (coalesce(order_items.original_price, order_items.price) - order_items.price) * order_items.quantity else 0 end), 0) as total')->value('total');
        $productsSold = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
            ->where('orders.created_at', '>=', $rangeStart)
            ->where('orders.created_at', '<', $rangeEndExclusive)
            ->sum('order_items.quantity');
        $recentOrders = (clone $orders)->with('items.product')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(10)
            ->through(fn (CafeOrder $order) => $this->orderData($order));

        return response()->json([
            'date' => $range['label'],
            'startDate' => $range['startDate'],
            'endDate' => $range['endDate'],
            'orderCount' => (clone $orders)->count(),
            'productsSold' => (int) $productsSold,
            'productSubtotal' => (float) (clone $orders)->sum('subtotal'),
            'tax' => (float) (clone $orders)->sum('tax'),
            'discounts' => (float) $discounts,
            'sales' => (float) (clone $orders)->sum('total'),
            'cashSales' => (float) (clone $orders)->where('payment_method', 'Cash')->sum('total'),
            'qrSales' => (float) (clone $orders)->where('payment_method', 'QR payment')->sum('total'),
            'cardSales' => (float) (clone $orders)->where('payment_method', 'Card')->sum('total'),
            'cardQrSales' => (float) (clone $orders)->whereIn('payment_method', ['Card', 'QR payment'])->sum('total'),
            'orders' => $recentOrders,
        ]);
    }

    public function updateOrder(Request $request, string $orderId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $existingOrder = CafeOrder::query()->where('shop_id', $shopId)->findOrFail($orderId);
        $data = $request->validate([
            'customerName' => [$existingOrder->order_type === 'online' ? 'required' : 'nullable', 'string', 'max:120'],
            'customerPhone' => ['nullable', 'string', 'max:80'],
            'paymentMethod' => ['required', Rule::in(['Cash', 'Card', 'QR payment', 'Pay at cafe'])],
            'items' => ['required', 'array', 'min:1'],
            'items.*.productId' => ['nullable', 'string', Rule::exists('products', 'id')->where('shop_id', $shopId)],
            'items.*.existingItemId' => ['nullable', 'integer'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:1000'],
        ]);

        return DB::transaction(function () use ($data, $orderId, $request): JsonResponse {
            $order = CafeOrder::query()->with('items.product')->lockForUpdate()->findOrFail($orderId);
            $lineItems = [];
            $subtotal = 0.0;

            foreach ($data['items'] as $requestedItem) {
                $existingItem = null;
                if (! empty($requestedItem['existingItemId'])) {
                    $existingItem = $order->items->firstWhere('id', (int) $requestedItem['existingItemId']);
                    abort_unless($existingItem, 422, 'An order item does not belong to this order.');
                }

                if (! empty($requestedItem['productId'])) {
                    $product = Product::query()
                        ->with(['promotions' => fn ($query) => $query->where('active', true)])
                        ->whereKey($requestedItem['productId'])
                        ->lockForUpdate()
                        ->firstOrFail();
                    $pricing = $this->productPricing($product);
                    $lineItem = [
                        'product_id' => $product->id,
                        'name' => $product->name,
                        'price' => $pricing['salePrice'],
                        'quantity' => (int) $requestedItem['quantity'],
                        'original_price' => $pricing['originalPrice'],
                        'promotion_name' => $pricing['promotion']['name'] ?? null,
                        'discount_percent' => $pricing['promotion']['discountPercent'] ?? null,
                    ];
                } else {
                    abort_unless($existingItem, 422, 'Select a product for each new order item.');
                    $lineItem = [
                        'product_id' => null,
                        'name' => $existingItem->name,
                        'price' => (float) $existingItem->price,
                        'quantity' => (int) $requestedItem['quantity'],
                        'original_price' => (float) ($existingItem->original_price ?? $existingItem->price),
                        'promotion_name' => $existingItem->promotion_name,
                        'discount_percent' => $existingItem->discount_percent,
                    ];
                }

                $subtotal += $lineItem['price'] * $lineItem['quantity'];
                $lineItems[] = $lineItem;
            }

            $subtotal = round($subtotal, 2);
            $taxRate = $order->tax_rate !== null ? (float) $order->tax_rate : $this->taxRate();
            $loyaltyDiscount = min($subtotal, round((float) ($order->loyalty_discount ?? 0), 2));
            $taxable = round(max(0, $subtotal - $loyaltyDiscount), 2);
            $tax = round($taxable * $taxRate / 100, 2);
            $shiftId = $order->shift_id;
            $previousTotal = (float) $order->total;
            $order->update([
                'customer_name' => trim($data['customerName'] ?? ''),
                'customer_phone' => trim($data['customerPhone'] ?? ''),
                'payment_method' => $data['paymentMethod'],
                'subtotal' => $subtotal,
                'tax_rate' => $taxRate,
                'loyalty_discount' => $loyaltyDiscount,
                'tax' => $tax,
                'total' => round($taxable + $tax, 2),
            ]);
            $order->items()->delete();
            foreach ($lineItems as $lineItem) {
                OrderItem::query()->create(['order_id' => $order->id, ...$lineItem]);
            }
            $this->refreshClosedShiftTotals($shiftId);

            ActivityLogger::record('update_order', $request->user(), 'order', $order->id, [
                'invoice' => $order->invoice,
                'previousTotal' => $previousTotal,
                'newTotal' => (float) $order->total,
                'paymentMethod' => $order->payment_method,
            ], $request);

            return response()->json($this->orderData($order->refresh()->load('items.product')));
        });
    }

    public function deleteOrder(Request $request, string $orderId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $data = $request->validate([
            'reason' => ['nullable', 'string', 'max:255'],
        ]);
        $reason = filled($data['reason'] ?? null) ? trim($data['reason']) : null;

        return DB::transaction(function () use ($orderId, $shopId, $request, $reason): JsonResponse {
            $order = CafeOrder::query()->where('shop_id', $shopId)->with('items')->lockForUpdate()->findOrFail($orderId);
            $shiftId = $order->shift_id;
            $snapshot = [
                'invoice' => $order->invoice,
                'orderType' => $order->order_type,
                'paymentMethod' => $order->payment_method,
                'subtotal' => (float) $order->subtotal,
                'tax' => (float) $order->tax,
                'total' => (float) $order->total,
                'customerName' => $order->customer_name,
                'cashierName' => $order->cashier_name,
                'itemCount' => (int) $order->items->sum('quantity'),
                'reason' => $reason,
            ];

            $order->forceFill([
                'status' => 'Void',
                'voided_at' => now(),
                'voided_by' => $request->user()->id,
                'void_reason' => $reason,
            ])->save();

            app(LoyaltyService::class)->revertOrderEffects($order);
            $order->delete();
            $this->refreshClosedShiftTotals($shiftId);

            ActivityLogger::record('void_order', $request->user(), 'order', $order->id, $snapshot, $request);

            return response()->json(['message' => 'Order voided.']);
        });
    }

    public function completeOrder(Request $request, string $orderId): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'cashier', 'super_admin'], true), 403, 'Only admin or cashier accounts can complete orders.');
        $shopId = $this->requireShopIdForStaff($request);
        $order = CafeOrder::query()->where('shop_id', $shopId)->findOrFail($orderId);
        abort_unless($order->order_type === 'online', 422, 'Only online orders can be marked complete.');
        $order->update(['status' => 'Complete']);

        ActivityLogger::record('complete_online_order', $request->user(), 'order', $order->id, [
            'invoice' => $order->invoice,
            'total' => (float) $order->total,
        ], $request, $shopId);

        return response()->json($this->orderData($order->refresh()->load('items.product')));
    }

    public function openShift(Request $request): JsonResponse
    {
        $shopId = $this->requireShopIdForStaff($request);

        return DB::transaction(function () use ($request, $shopId): JsonResponse {
            // Serialize shift creation even when no open shift row exists yet.
            DB::table('settings')->insertOrIgnore([
                'key' => 'openShiftLock',
                'value' => '1',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('settings')->where('key', 'openShiftLock')->lockForUpdate()->first();

            if (CafeShift::query()->where('shop_id', $shopId)->where('opened_by', $request->user()->id)->whereNull('closed_at')->exists()) {
                abort(409, 'A shift is already open.');
            }

            $shift = CafeShift::query()->create([
                'id' => (string) Str::orderedUuid(),
                'shop_id' => $shopId,
                'opened_by' => $request->user()->id,
                'opened_at' => now(),
            ]);

            ActivityLogger::record('open_shift', $request->user(), 'shift', $shift->id, [], $request, $shopId);

            return response()->json($this->shiftData($shift), 201);
        });
    }

    public function closeShift(Request $request): JsonResponse
    {
        $force = $request->boolean('force');

        return DB::transaction(function () use ($request, $force): JsonResponse {
            $shift = CafeShift::query()
                ->where('opened_by', $request->user()->id)
                ->whereNull('closed_at')
                ->lockForUpdate()
                ->firstOrFail();

            $unsettledOnlineCount = CafeOrder::query()
                ->where('order_type', 'online')
                ->whereIn('status', ['New', 'pending'])
                ->count();
            if ($unsettledOnlineCount > 0 && ! $force) {
                return response()->json([
                    'message' => 'There are unsettled online orders. Complete them before closing the shift, or confirm closing anyway.',
                    'unsettledOnlineCount' => $unsettledOnlineCount,
                    'requiresConfirmation' => true,
                ], 409);
            }

            $breakdown = $this->calculateShiftBreakdown($shift->id);

            if ($breakdown['order_count'] === 0 && $breakdown['void_count'] === 0) {
                $shift->delete();
                ActivityLogger::record('close_shift', $request->user(), 'shift', $shift->id, [
                    'recorded' => false,
                    'unsettledOnlineCount' => $unsettledOnlineCount,
                    'forced' => $force,
                ], $request);

                return response()->json([
                    'recorded' => false,
                    'unsettledOnlineCount' => $unsettledOnlineCount,
                ]);
            }

            $shift->update([
                'closed_at' => now(),
                ...$breakdown,
            ]);

            ActivityLogger::record('close_shift', $request->user(), 'shift', $shift->id, [
                'recorded' => true,
                'orderCount' => $breakdown['order_count'],
                'salesTotal' => $breakdown['sales_total'],
                'cashTotal' => $breakdown['cash_total'],
                'cardTotal' => $breakdown['card_total'],
                'qrTotal' => $breakdown['qr_total'],
                'voidCount' => $breakdown['void_count'],
                'voidTotal' => $breakdown['void_total'],
                'unsettledOnlineCount' => $unsettledOnlineCount,
                'forced' => $force,
            ], $request);

            return response()->json([
                ...$this->shiftData($shift->refresh()),
                'recorded' => true,
                'unsettledOnlineCount' => $unsettledOnlineCount,
            ]);
        });
    }

    public function storeCashier(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6'],
            'active' => ['sometimes', 'boolean'],
        ]);
        $data['role'] = 'cashier';
        $data['shop_id'] = $shopId;
        $user = User::query()->create($data);

        ActivityLogger::record('create_cashier', $request->user(), 'user', $user->id, [
            'email' => $user->email,
        ], $request, $shopId);

        return response()->json(app(AuthController::class)->userData($user), 201);
    }

    public function updateCashier(Request $request, int $userId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $user = User::query()->where('role', 'cashier')->where('shop_id', $shopId)->findOrFail($userId);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users')->ignore($user->id)],
            'password' => ['nullable', 'string', 'min:6'],
            'active' => ['required', 'boolean'],
        ]);
        $passwordChanged = filled($data['password'] ?? null);
        $wasDisabled = $user->active && ! $data['active'];
        $statusChanged = (bool) $user->active !== (bool) $data['active'];
        if (! $passwordChanged) {
            unset($data['password']);
        }
        $user->update($data);

        if ($passwordChanged || $wasDisabled) {
            $user->tokens()->delete();
        }

        if ($passwordChanged) {
            ActivityLogger::record('reset_cashier_password', $request->user(), 'user', $user->id, [
                'tokensRevoked' => true,
            ], $request, $shopId);
        }
        if ($statusChanged) {
            ActivityLogger::record('toggle_cashier_status', $request->user(), 'user', $user->id, [
                'active' => (bool) $data['active'],
                'tokensRevoked' => $wasDisabled,
            ], $request, $shopId);
        }

        return response()->json(app(AuthController::class)->userData($user->refresh()));
    }

    public function deleteCashier(Request $request, int $userId): JsonResponse
    {
        $this->managerOnly($request);
        $shopId = $this->requireShopIdForStaff($request);
        $user = User::query()->where('role', 'cashier')->where('shop_id', $shopId)->findOrFail($userId);
        $user->tokens()->delete();
        $user->forceFill(['active' => false])->save();
        $user->delete();

        ActivityLogger::record('deactivate_cashier', $request->user(), 'user', $user->id, [
            'email' => $user->email,
        ], $request, $shopId);

        return response()->json(['message' => 'Cashier removed.']);
    }

    public function getAdminShop(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop, 404, 'No active shop found.');

        return response()->json(['shop' => $shop->toApiArray($request->user()->isSuperAdmin())]);
    }

    public function uploadAdminShopLogo(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        if (! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Shop name and logo are managed by Super Admin. Please contact Super Admin to update them.',
                'code' => 'BRANDING_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop, 404, 'No active shop found.');

        $request->validate([
            'logo' => ['required', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        $oldUrl = $shop->logo_url;
        $path = $request->file('logo')->store('shops', 'public');
        if (! $path) {
            return response()->json(['message' => 'Unable to save the shop logo.'], 500);
        }

        $shop->logo_url = '/storage/'.ltrim($path, '/');
        $shop->save();

        if ($oldUrl && str_starts_with($oldUrl, '/storage/')) {
            \Illuminate\Support\Facades\Storage::disk('public')->delete(ltrim(substr($oldUrl, strlen('/storage/')), '/'));
        }

        ActivityLogger::record('admin_uploaded_shop_logo', $request->user(), 'shop', $shop->id, [], $request, (int) $shop->id);

        return response()->json(['shop' => $shop->refresh()->toApiArray($request->user()->isSuperAdmin())]);
    }

    public function deleteAdminShopLogo(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        if (! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Shop name and logo are managed by Super Admin. Please contact Super Admin to update them.',
                'code' => 'BRANDING_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop, 404, 'No active shop found.');

        $oldUrl = $shop->logo_url;
        $shop->logo_url = null;
        $shop->save();

        if ($oldUrl && str_starts_with($oldUrl, '/storage/')) {
            \Illuminate\Support\Facades\Storage::disk('public')->delete(ltrim(substr($oldUrl, strlen('/storage/')), '/'));
        }

        ActivityLogger::record('admin_deleted_shop_logo', $request->user(), 'shop', $shop->id, [], $request, (int) $shop->id);

        return response()->json(['shop' => $shop->refresh()->toApiArray($request->user()->isSuperAdmin())]);
    }

    public function updateAdminShop(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop, 404, 'No active shop found.');

        // Admins cannot change plan, status, expires_at, shop name/logo, online ordering/OTP, or Telegram bot credentials/settings.
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:120'],
            'logoUrl' => ['nullable', 'string', 'max:500'],
            'taxRate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'exchangeRate' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
            'allowOnlineOrder' => ['sometimes', 'boolean'],
            'requirePhoneOtp' => ['sometimes', 'boolean'],
            'otpChannel' => ['sometimes', Rule::in([Shop::OTP_NONE, Shop::OTP_SMS, Shop::OTP_TELEGRAM])],
            'telegramChatId' => ['nullable', 'string', 'max:80'],
            'telegramDailyEnabled' => ['sometimes', 'boolean'],
        ]);

        // Only Super Admin may change shop name or logo.
        $isChangingBranding = array_key_exists('name', $data) || array_key_exists('logoUrl', $data);
        if ($isChangingBranding && ! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Shop name and logo are managed by Super Admin. Please contact Super Admin to update them.',
                'code' => 'BRANDING_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }

        // Only Super Admin may configure public online ordering or phone OTP settings.
        $isChangingOnlineOrder = array_key_exists('allowOnlineOrder', $data)
            || array_key_exists('requirePhoneOtp', $data)
            || array_key_exists('otpChannel', $data);
        if ($isChangingOnlineOrder && ! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Public online ordering and OTP settings are managed by Super Admin. Please contact Super Admin to update them.',
                'code' => 'ONLINE_ORDER_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }

        // Only Pro shops can have public online ordering or OTP enabled.
        if ($isChangingOnlineOrder && ! $shop->isPro()) {
            $triesToEnable = (bool) ($data['allowOnlineOrder'] ?? false)
                || (bool) ($data['requirePhoneOtp'] ?? false)
                || (isset($data['otpChannel']) && $data['otpChannel'] !== Shop::OTP_NONE);
            if ($triesToEnable) {
                return response()->json([
                    'message' => 'Public online ordering and OTP verification require the Pro plan.',
                    'code' => 'PLAN_UPGRADE_REQUIRED',
                    'requiredPlan' => Shop::PLAN_PRO,
                    'currentPlan' => $shop->plan,
                ], 403);
            }
        }

        // Only Super Admin may configure Telegram bot settings or Chat ID.
        $isChangingTelegram = array_key_exists('telegramDailyEnabled', $data) || array_key_exists('telegramChatId', $data);
        if ($isChangingTelegram && ! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Telegram bot settings are managed by Super Admin. Please contact Super Admin to update or enable them.',
                'code' => 'BOT_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }

        $nextRequireOtp = array_key_exists('requirePhoneOtp', $data)
            ? (bool) $data['requirePhoneOtp']
            : (bool) $shop->require_phone_otp;
        $nextOtpChannel = array_key_exists('otpChannel', $data)
            ? (string) $data['otpChannel']
            : (string) ($shop->otp_channel ?: Shop::OTP_NONE);
        if ($shop->isPro() && $nextRequireOtp && $nextOtpChannel === Shop::OTP_NONE) {
            return response()->json([
                'message' => 'Select an OTP delivery channel (SMS or Telegram) when phone OTP verification is enabled.',
                'code' => 'OTP_CHANNEL_REQUIRED',
            ], 422);
        }

        $updates = [];
        if (array_key_exists('name', $data)) {
            $updates['name'] = $data['name'];
        }
        if (array_key_exists('logoUrl', $data)) {
            $rawLogo = trim((string) ($data['logoUrl'] ?? ''));
            if ($rawLogo === '') {
                $updates['logo_url'] = null;
            } elseif (str_starts_with($rawLogo, '/storage/') || (preg_match('#^https?://#i', $rawLogo) && filter_var($rawLogo, FILTER_VALIDATE_URL))) {
                $updates['logo_url'] = $rawLogo;
            } else {
                return response()->json([
                    'message' => 'Logo URL must start with http://, https://, or be an uploaded image.',
                    'errors' => ['logoUrl' => ['Logo URL must start with http:// or https://.']],
                ], 422);
            }
        }
        if (array_key_exists('taxRate', $data)) {
            $updates['tax_rate'] = round((float) $data['taxRate'], 2);
        }
        if (array_key_exists('exchangeRate', $data)) {
            $updates['exchange_rate'] = round((float) $data['exchangeRate'], 2);
        }
        if ($shop->isPro()) {
            if (array_key_exists('allowOnlineOrder', $data)) {
                $updates['allow_online_order'] = (bool) $data['allowOnlineOrder'];
            }
            if (array_key_exists('requirePhoneOtp', $data)) {
                $updates['require_phone_otp'] = (bool) $data['requirePhoneOtp'];
            }
            if (array_key_exists('otpChannel', $data)) {
                $updates['otp_channel'] = (string) $data['otpChannel'];
            }
        } elseif ($isChangingOnlineOrder) {
            $updates['allow_online_order'] = false;
            $updates['require_phone_otp'] = false;
            $updates['otp_channel'] = Shop::OTP_NONE;
        }
        if (array_key_exists('telegramChatId', $data)) {
            $updates['telegram_chat_id'] = $data['telegramChatId'];
        }
        if (array_key_exists('telegramDailyEnabled', $data)) {
            $updates['telegram_daily_enabled'] = (bool) $data['telegramDailyEnabled'];
        }

        if ($updates !== []) {
            $shop->update($updates);
            ActivityLogger::record('admin_updated_shop', $request->user(), 'shop', $shop->id, [
                'changed' => array_keys($updates),
            ], $request, (int) $shop->id);
        }

        return response()->json(['shop' => $shop->refresh()->toApiArray($request->user()->isSuperAdmin())]);
    }

    public function saveSettings(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $data = $request->validate([
            'telegramBotUsername' => ['nullable', 'string', 'regex:/^[a-zA-Z0-9_]{5,32}$/'],
            'taxRate' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'exchangeRate' => ['nullable', 'numeric', 'gt:0', 'max:1000000'],
        ]);
        if (array_key_exists('telegramBotUsername', $data) && ! $request->user()->isSuperAdmin()) {
            return response()->json([
                'message' => 'Telegram bot settings are managed by Super Admin.',
                'code' => 'BOT_MANAGED_BY_SUPER_ADMIN',
            ], 403);
        }
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if (array_key_exists('telegramBotUsername', $data)) {
            DB::table('settings')->updateOrInsert(
                ['key' => 'telegramBotUsername'],
                ['value' => $data['telegramBotUsername'] ?? '', 'updated_at' => now(), 'created_at' => now()],
            );
        }
        if (array_key_exists('taxRate', $data)) {
            $val = round((float) $data['taxRate'], 2);
            if ($shop) {
                $shop->update(['tax_rate' => $val]);
            }
            DB::table('settings')->updateOrInsert(
                ['key' => 'taxRate'],
                ['value' => (string) $val, 'updated_at' => now(), 'created_at' => now()],
            );
        }
        if (array_key_exists('exchangeRate', $data)) {
            $val = round((float) $data['exchangeRate'], 2);
            if ($shop) {
                $shop->update(['exchange_rate' => $val]);
            }
            DB::table('settings')->updateOrInsert(
                ['key' => 'exchangeRate'],
                ['value' => (string) $val, 'updated_at' => now(), 'created_at' => now()],
            );
        }

        return response()->json($this->settingsData());
    }

    private function validatedProduct(Request $request, ?Product $product = null): array
    {
        $legacyImageUrl = $request->input('image');
        if (is_string($legacyImageUrl)) {
            $isLocalStoredPath = str_starts_with($legacyImageUrl, '/storage/') || str_starts_with($legacyImageUrl, 'products/');
            $request->merge([
                'imageUrl' => $request->input('imageUrl') ?: ($product && $isLocalStoredPath ? null : $legacyImageUrl),
                'image' => null,
            ]);
        }

        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $data = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'category' => ['required', 'string', Rule::exists('categories', 'name')->when($shopId !== null, fn ($r) => $r->where('shop_id', $shopId))],
            'description' => ['nullable', 'string', 'max:120'],
            'price' => ['required', 'numeric', 'gt:0', 'max:99999999.99'],
            'imageUrl' => ['nullable', 'url:http,https', 'max:2048'],
            'image' => ['nullable', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
            'available' => ['required', 'boolean'],
            'barcode' => ['nullable', 'digits:13', Rule::unique('products', 'barcode')->ignore($product?->id, 'id')],
        ]);
        if (! $product && ! $request->hasFile('image') && blank($data['imageUrl'] ?? null)) {
            abort(422, 'Choose a product image file or provide an image URL.');
        }
        $data['description'] = $data['description'] ?? '';
        if (blank($data['barcode'] ?? null)) {
            unset($data['barcode']);
        }

        return $data;
    }

    private function storeProductImage(Request $request): ?string
    {
        if (! $request->hasFile('image')) {
            return null;
        }

        $path = $request->file('image')->store('products', 'public');
        if (! $path) {
            throw new \RuntimeException('Unable to save the product image.');
        }

        return $path;
    }

    private function deleteStoredProductImage(?string $oldImage, ?string $newImage): void
    {
        if ($oldImage && $oldImage !== $newImage && ! str_starts_with($oldImage, 'http') && ! Storage::disk('public')->delete($oldImage)) {
            Log::warning('Unable to delete the previous product image.', ['path' => $oldImage]);
        }
    }

    private function publicMenuProductData(Product $product): array
    {
        $pricing = $this->productPricing($product);

        return [
            'id' => 'm-'.substr(hash('sha256', 'menu:'.$product->id), 0, 16),
            'name' => $product->name,
            'category' => $product->category,
            'description' => $product->description,
            'price' => (float) $product->price,
            'salePrice' => $pricing['promotion'] ? $pricing['salePrice'] : null,
            'promotion' => $pricing['promotion'],
            'image' => $product->image && ! str_starts_with($product->image, 'http') ? '/storage/'.ltrim($product->image, '/') : $product->image,
            'available' => (bool) $product->available,
        ];
    }

    private function productData(Product $product): array
    {
        $pricing = $this->productPricing($product);

        return [
            'id' => $product->id,
            'barcode' => $product->barcode,
            'name' => $product->name,
            'category' => $product->category,
            'description' => $product->description,
            'price' => (float) $product->price,
            'salePrice' => $pricing['promotion'] ? $pricing['salePrice'] : null,
            'promotion' => $pricing['promotion'],
            'image' => $product->image && ! str_starts_with($product->image, 'http') ? '/storage/'.ltrim($product->image, '/') : $product->image,
            'available' => (bool) $product->available,
            'createdAt' => $product->created_at?->toISOString(),
            'updatedAt' => $product->updated_at?->toISOString(),
        ];
    }

    private function orderData(CafeOrder $order): array
    {
        return [
            'id' => $order->id,
            'invoice' => $order->invoice,
            'createdAt' => $order->created_at->toISOString(),
            'updatedAt' => $order->updated_at?->toISOString(),
            'userId' => $order->user_id,
            'customerName' => $order->customer_name,
            'customerPhone' => $order->customer_phone,
            'paymentMethod' => $order->payment_method,
            'cashierName' => $order->cashier_name,
            'orderType' => $order->order_type,
            'source' => $order->source ?: ($order->order_type === 'online' ? 'online' : 'pos'),
            'fulfillmentType' => $order->fulfillment_type,
            'tableCode' => $order->table_code,
            'customerNotes' => $order->customer_notes,
            'deliveryAddress' => $order->delivery_address,
            'latitude' => $order->latitude === null ? null : (float) $order->latitude,
            'longitude' => $order->longitude === null ? null : (float) $order->longitude,
            'mapsUrl' => CustomerMenuBotService::resolveMapsUrl($order),
            'phoneVerifiedAt' => $order->phone_verified_at?->toISOString(),
            'khqrReference' => $order->khqr_reference,
            'paymentVerifiedAt' => $order->payment_verified_at?->toISOString(),
            'status' => $order->status,
            'shiftId' => $order->shift_id,
            'items' => $order->items->map(fn (OrderItem $item) => [
                'id' => $item->product_id ?? (string) $item->id,
                'productId' => $item->product_id,
                'orderItemId' => (int) $item->id,
                'orderId' => $item->order_id,
                'name' => $item->name,
                'price' => (float) $item->price,
                'originalPrice' => (float) ($item->original_price ?? $item->price),
                'promotionName' => $item->promotion_name,
                'discountPercent' => $item->discount_percent === null ? null : (float) $item->discount_percent,
                'currentPrice' => $item->product ? (float) $item->product->price : null,
                'quantity' => (int) $item->quantity,
                'createdAt' => $item->created_at?->toISOString(),
                'updatedAt' => $item->updated_at?->toISOString(),
            ])->values(),
            'subtotal' => (float) $order->subtotal,
            'taxRate' => $order->tax_rate === null ? null : (float) $order->tax_rate,
            'tax' => (float) $order->tax,
            'total' => (float) $order->total,
            'loyaltyDiscount' => (float) ($order->loyalty_discount ?? 0),
            'loyaltyRewardLabel' => $order->loyalty_reward_label,
            'loyaltyCard' => $order->loyaltyCard ? [
                'id' => $order->loyaltyCard->id,
                'code' => $order->loyaltyCard->code,
                'name' => $order->loyaltyCard->name,
            ] : null,
            'loyaltyReward' => $order->loyaltyReward ? [
                'id' => $order->loyaltyReward->id,
                'title' => $order->loyaltyReward->title,
            ] : null,
        ];
    }

    /**
     * Resolve the save points card and reward attached to a new order.
     *
     * @return array{0: ?LoyaltyCard, 1: ?LoyaltyReward, 2: float, 3: ?string, 4: ?array}
     */
    private function resolveLoyalty(array $data, float $subtotal): array
    {
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if ($shop && $shop->loyalty_enabled === false) {
            return [null, null, 0.0, null, null];
        }

        $code = trim((string) ($data['loyaltyCardCode'] ?? ''));
        if ($code === '') {
            return [null, null, 0.0, null, null];
        }

        abort_if(LoyaltyRule::query()->where('active', true)->doesntExist(), 422, 'This save points card is expired.');

        $card = LoyaltyCard::query()->where('code', LoyaltyCard::normalizeCode($code))->lockForUpdate()->first();
        abort_unless($card, 422, 'This save points card was not found. Check the code and try again.');

        $rewardId = $data['loyaltyRewardId'] ?? null;
        if (blank($rewardId)) {
            return [$card, null, 0.0, null, null];
        }

        $reward = LoyaltyReward::query()
            ->with('rule')
            ->whereKey($rewardId)
            ->where('loyalty_card_id', $card->id)
            ->where('status', LoyaltyReward::STATUS_AVAILABLE)
            ->lockForUpdate()
            ->first();
        abort_unless($reward, 422, 'This save points reward is no longer available.');
        abort_if($reward->isExpiredRuleReward(), 422, 'This promotion is expired.');

        if ($reward->source !== LoyaltyReward::SOURCE_RULE) {
            $conditionMet = LoyaltyRule::query()
                ->where('active', true)
                ->where('required_visits', '<=', $card->cycle_visits)
                ->where('required_spend', '<=', $card->cycle_spend)
                ->exists();
            abort_unless($conditionMet, 422, 'Save points condition is not complete yet.');
        }

        if ($reward->type === LoyaltyRule::REWARD_FREE_PRODUCT) {
            $product = $reward->reward_product_id
                ? Product::query()->whereKey($reward->reward_product_id)->lockForUpdate()->first()
                : null;
            abort_unless($product && $product->available, 422, 'The free item for this reward is not available right now. Choose another reward or remove it.');

            return [$card, $reward, 0.0, $reward->title, [
                'product_id' => $product->id,
                'name' => $product->name,
                'price' => 0.0,
                'quantity' => 1,
                'original_price' => (float) $product->price,
                'promotion_name' => $reward->title,
                'discount_percent' => 100.0,
            ]];
        }

        $percent = min(100.0, max(0.0, (float) ($reward->percent ?? 0)));
        $discount = round($subtotal * $percent / 100, 2);

        return [$card, $reward, min($discount, $subtotal), $reward->title, null];
    }

    private function productPricing(Product $product): array
    {
        $promotion = $product->relationLoaded('promotions')
            ? $product->promotions->first()
            : $product->promotions()->where('active', true)->first();
        $originalPrice = (float) $product->price;
        $discountPercent = $promotion ? (float) $promotion->discount_percent : 0.0;
        $salePrice = $promotion
            ? round($originalPrice * (1 - $discountPercent / 100), 2)
            : $originalPrice;

        return [
            'originalPrice' => $originalPrice,
            'salePrice' => $salePrice,
            'promotion' => $promotion ? [
                'name' => $promotion->name,
                'discountPercent' => $discountPercent,
            ] : null,
        ];
    }

    private function openShiftData(User $user): ?array
    {
        $shift = CafeShift::query()->where('opened_by', $user->id)->whereNull('closed_at')->first();

        return $shift ? $this->shiftData($shift) : null;
    }

    private function shiftData(CafeShift $shift): array
    {
        return [
            'id' => $shift->id,
            'openedAt' => $shift->opened_at->toISOString(),
            'openedBy' => $shift->openedByUser?->name ?? '',
            'closedAt' => $shift->closed_at?->toISOString(),
            'orderCount' => $shift->order_count,
            'salesTotal' => (float) $shift->sales_total,
            'cashTotal' => (float) ($shift->cash_total ?? 0),
            'cardTotal' => (float) ($shift->card_total ?? 0),
            'qrTotal' => (float) ($shift->qr_total ?? 0),
            'voidCount' => (int) ($shift->void_count ?? 0),
            'voidTotal' => (float) ($shift->void_total ?? 0),
        ];
    }

    private function settingsData(): array
    {
        return [
            'telegramBotUsername' => DB::table('settings')->where('key', 'telegramBotUsername')->value('value') ?? '',
            'taxRate' => $this->taxRate(),
            'exchangeRate' => $this->exchangeRate(),
        ];
    }

    private function exchangeRate(): float
    {
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if ($shop && $shop->exchange_rate !== null) {
            return round(max(0.01, min(1000000, (float) $shop->exchange_rate)), 2);
        }

        $value = DB::table('settings')->where('key', 'exchangeRate')->value('value');
        $exchangeRate = is_numeric($value) ? (float) $value : 4000.0;

        return round(max(0.01, min(1000000, $exchangeRate)), 2);
    }

    private function taxRate(): float
    {
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        if ($shop && $shop->tax_rate !== null) {
            return round(max(0, min(100, (float) $shop->tax_rate)), 2);
        }

        $value = DB::table('settings')->where('key', 'taxRate')->value('value');
        $taxRate = is_numeric($value) ? (float) $value : 10.0;

        return round(max(0, min(100, $taxRate)), 2);
    }

    private function dashboardData(User $user): array
    {
        $isAdmin = in_array($user->role, ['admin', 'super_admin'], true);
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        $cafeTime = app(CafeTime::class);
        $cafeTimezone = config('app.cafe_timezone', 'Asia/Bangkok');
        $localNow = now($cafeTimezone);
        $today = $localNow->toDateString();
        [$todayStart, $tomorrowStart] = $cafeTime->utcBoundsForDate($today);
        $todayOrders = CafeOrder::query()
            ->where('created_at', '>=', $todayStart)
            ->where('created_at', '<', $tomorrowStart);
        $todayItems = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->whereNull('orders.deleted_at')
            ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
            ->where('orders.created_at', '>=', $todayStart)
            ->where('orders.created_at', '<', $tomorrowStart);
        $todayDiscounts = (clone $todayItems)->selectRaw('coalesce(sum(case when coalesce(order_items.original_price, order_items.price) > order_items.price then (coalesce(order_items.original_price, order_items.price) - order_items.price) * order_items.quantity else 0 end), 0) as total')->value('total');

        $lastSevenDays = collect();
        $bestSellers = collect();
        $salesByCategory = collect();
        $totalSales = 0.0;
        $totalOrderCount = 0;

        if ($isAdmin) {
            $sevenDaysAgo = $localNow->copy()->subDays(6)->toDateString();
            [$sevenDayStart] = $cafeTime->utcBoundsForDate($sevenDaysAgo);
            $lastSevenDays = collect(range(6, 0))->map(function (int $daysAgo) use ($cafeTime, $localNow): array {
                $date = $localNow->copy()->subDays($daysAgo)->toDateString();
                [$dayStart, $nextDayStart] = $cafeTime->utcBoundsForDate($date);
                $sales = CafeOrder::query()
                    ->where('created_at', '>=', $dayStart)
                    ->where('created_at', '<', $nextDayStart)
                    ->sum('total');

                return ['date' => $date, 'sales' => (float) $sales];
            })->values();
            $bestSellers = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->leftJoin('products', 'order_items.product_id', '=', 'products.id')
                ->whereNull('orders.deleted_at')
                ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
                ->where('orders.created_at', '>=', $sevenDayStart)
                ->selectRaw('order_items.product_id as id, order_items.name, coalesce(max(products.image), \'\') as image, max(order_items.price) as price, sum(order_items.quantity) as quantity, sum(order_items.price * order_items.quantity) as revenue')
                ->groupBy('order_items.product_id', 'order_items.name')
                ->orderByDesc('quantity')
                ->limit(5)
                ->get()
                ->map(fn ($item): array => [
                    'id' => $item->id ?? $item->name,
                    'name' => $item->name,
                    'image' => $item->image,
                    'price' => (float) $item->price,
                    'quantity' => (int) $item->quantity,
                    'revenue' => (float) $item->revenue,
                ]);
            $salesByCategory = DB::table('order_items')
                ->join('orders', 'orders.id', '=', 'order_items.order_id')
                ->leftJoin('products', 'order_items.product_id', '=', 'products.id')
                ->whereNull('orders.deleted_at')
                ->when($shopId !== null, fn ($q) => $q->where('orders.shop_id', $shopId))
                ->selectRaw("coalesce(nullif(products.category, ''), 'Uncategorized') as category, sum(order_items.quantity) as quantity, sum(order_items.price * order_items.quantity) as revenue")
                ->groupByRaw("coalesce(nullif(products.category, ''), 'Uncategorized')")
                ->orderByDesc('revenue')
                ->get()
                ->map(fn ($item): array => [
                    'category' => $item->category,
                    'quantity' => (int) $item->quantity,
                    'revenue' => (float) $item->revenue,
                ]);
            $allOrders = CafeOrder::query()
                ->selectRaw('count(*) as order_count, coalesce(sum(total), 0) as sales_total')
                ->first();
            $totalSales = (float) $allOrders->sales_total;
            $totalOrderCount = (int) $allOrders->order_count;
        }

        $effectiveShopId = app(ShopContext::class)->resolveEffectiveShopId();
        $this->markLateOnlineOrders($effectiveShopId);
        $lateCutoff = now()->subHour();

        return [
            'todayDate' => $today,
            'todaySales' => (float) (clone $todayOrders)->sum('total'),
            'todayOrderCount' => (clone $todayOrders)->count(),
            'todayProductsSold' => (int) (clone $todayItems)->sum('order_items.quantity'),
            'todayProductSubtotal' => (float) (clone $todayOrders)->sum('subtotal'),
            'todayTax' => (float) (clone $todayOrders)->sum('tax'),
            'todayCashSales' => (float) (clone $todayOrders)->where('payment_method', 'Cash')->sum('total'),
            'todayQrSales' => (float) (clone $todayOrders)->where('payment_method', 'QR payment')->sum('total'),
            'todayCardSales' => (float) (clone $todayOrders)->where('payment_method', 'Card')->sum('total'),
            'todayDiscounts' => (float) $todayDiscounts,
            'totalSales' => $totalSales,
            'totalOrderCount' => $totalOrderCount,
            'newOnlineCount' => CafeOrder::query()
                ->where('order_type', 'online')
                ->whereIn('status', ['New', 'pending'])
                ->where('created_at', '>', $lateCutoff)
                ->count(),
            'lowStockCount' => (function () use ($effectiveShopId): int {
                $activeShop = $effectiveShopId ? Shop::query()->find($effectiveShopId) : app(ShopContext::class)->resolveEffectiveShop();
                if (! $activeShop || $activeShop->plan !== 'pro' || ! Schema::hasTable('stock_items')) {
                    return 0;
                }

                return StockItem::query()
                    ->where('active', true)
                    ->whereColumn('quantity', '<=', 'low_stock_threshold')
                    ->count();
            })(),
            'latestOnlineOrders' => CafeOrder::query()
                ->where('order_type', 'online')
                ->whereIn('status', ['New', 'pending'])
                ->where('created_at', '>', $lateCutoff)
                ->with(['items.product', 'loyaltyCard', 'loyaltyReward'])
                ->orderByDesc('created_at')
                ->orderByDesc('id')
                ->limit(5)
                ->get()
                ->map(fn (CafeOrder $order) => $this->orderData($order))
                ->values(),
            'lastSevenDays' => $lastSevenDays,
            'bestSellers' => $bestSellers,
            'salesByCategory' => $salesByCategory,
        ];
    }

    private function markLateOnlineOrders(?int $shopId = null): void
    {
        CafeOrder::withoutShopScope()
            ->when($shopId !== null, fn ($query) => $query->where('shop_id', $shopId))
            ->where('order_type', 'online')
            ->whereIn('status', ['New', 'pending'])
            ->where('created_at', '<=', now()->subHour())
            ->update(['status' => 'Late']);
    }

    /**
     * @return array{order_count: int, sales_total: float, cash_total: float, card_total: float, qr_total: float, void_count: int, void_total: float}
     */
    private function calculateShiftBreakdown(string $shiftId): array
    {
        $totals = CafeOrder::query()->where('shift_id', $shiftId)
            ->selectRaw("
                count(*) as order_count,
                coalesce(sum(total), 0) as sales_total,
                coalesce(sum(case when payment_method = 'Cash' then total else 0 end), 0) as cash_total,
                coalesce(sum(case when payment_method = 'Card' then total else 0 end), 0) as card_total,
                coalesce(sum(case when payment_method = 'QR payment' then total else 0 end), 0) as qr_total
            ")
            ->first();
        $voids = CafeOrder::onlyTrashed()->where('shift_id', $shiftId)
            ->selectRaw('count(*) as void_count, coalesce(sum(total), 0) as void_total')
            ->first();

        return [
            'order_count' => (int) ($totals->order_count ?? 0),
            'sales_total' => round((float) ($totals->sales_total ?? 0), 2),
            'cash_total' => round((float) ($totals->cash_total ?? 0), 2),
            'card_total' => round((float) ($totals->card_total ?? 0), 2),
            'qr_total' => round((float) ($totals->qr_total ?? 0), 2),
            'void_count' => (int) ($voids->void_count ?? 0),
            'void_total' => round((float) ($voids->void_total ?? 0), 2),
        ];
    }

    private function refreshClosedShiftTotals(?string $shiftId): void
    {
        if (! $shiftId) {
            return;
        }

        $shift = CafeShift::query()->whereKey($shiftId)->whereNotNull('closed_at')->first();
        if (! $shift) {
            return;
        }

        $shift->update($this->calculateShiftBreakdown($shiftId));
    }

    public function downloadReportPdf(Request $request, TelegramDailyReportService $service): Response
    {
        $this->managerOnly($request);
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop !== null, 422, 'Select a shop before exporting the PDF report.');

        $data = $request->validate([
            'startDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'endDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'language' => ['sometimes', 'nullable', 'in:km,en'],
        ]);

        $lang = TelegramDailyReportService::resolveLanguage($request, $data['language'] ?? null);
        $summary = $service->buildSummary($shop, $data['startDate'] ?? null, $data['endDate'] ?? null, $lang);
        $pdf = $service->buildPdf($summary);
        $filename = $service->pdfFilename($summary);

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            'Cache-Control' => 'no-store, no-cache, must-revalidate',
        ]);
    }

    public function sendReportTelegram(Request $request, TelegramDailyReportService $service): JsonResponse
    {
        $this->managerOnly($request);
        $shop = app(ShopContext::class)->resolveEffectiveShop();
        abort_unless($shop !== null, 422, 'Select a shop before sending the PDF report.');

        $data = $request->validate([
            'startDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'endDate' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'language' => ['sometimes', 'nullable', 'in:km,en'],
        ]);

        $lang = TelegramDailyReportService::resolveLanguage($request, $data['language'] ?? null);
        TelegramDailyReportService::rememberLanguage($lang);
        $log = $service->sendForShop($shop, $data['startDate'] ?? null, $data['endDate'] ?? null, $lang);

        ActivityLogger::record('admin_sent_telegram_pdf_report', $request->user(), 'shop', $shop->id, [
            'status' => $log->status,
            'language' => $lang,
            'startDate' => $data['startDate'] ?? $log->report_date?->toDateString(),
            'endDate' => $data['endDate'] ?? $log->report_date?->toDateString(),
            'error' => $log->error,
        ], $request, (int) $shop->id);

        if ($log->status !== 'sent') {
            return response()->json([
                'status' => $log->status,
                'message' => $log->error ?: 'Could not send PDF report to Telegram.',
                'error' => $log->error,
            ], 422);
        }

        return response()->json([
            'status' => 'sent',
            'format' => 'pdf',
            'language' => $lang,
            'sentAt' => $log->sent_at?->toISOString(),
            'message' => 'PDF sales report sent to Telegram.',
        ]);
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can access that page.');
    }

    private function generateUniqueInvoice(Shop $shop, \Carbon\CarbonInterface $createdAt): string
    {
        $cafeTime = app(CafeTime::class);
        $cafeDate = $createdAt->copy()->setTimezone(config('app.cafe_timezone', 'Asia/Phnom_Penh'));
        [$dayStart, $nextDayStart] = $cafeTime->utcBoundsForDate($cafeDate->toDateString());

        $prefix = (int) $shop->id === 1
            ? 'GD'
            : strtoupper(substr(preg_replace('/[^A-Za-z0-9]/', '', (string) $shop->slug) ?: ('S'.$shop->id), 0, 3));

        $nextNumber = CafeOrder::withoutShopScope()
            ->withTrashed()
            ->where('shop_id', $shop->id)
            ->where('created_at', '>=', $dayStart)
            ->where('created_at', '<', $nextDayStart)
            ->count() + 1;

        $invoice = sprintf('%s-%s-%03d', $prefix, $cafeDate->format('Ymd'), $nextNumber);
        $attempt = 0;
        // Check uniqueness globally so MySQL's orders_invoice_unique index never collides across shops.
        while (CafeOrder::withoutShopScope()->withTrashed()->where('invoice', $invoice)->exists()) {
            $attempt++;
            if ($attempt <= 50) {
                $invoice = sprintf('%s-%s-%03d', $prefix, $cafeDate->format('Ymd'), $nextNumber + $attempt);
            } else {
                $invoice = sprintf('%s-%s-%s', $prefix, $cafeDate->format('Ymd'), Str::upper(Str::random(5)));
            }
        }

        return $invoice;
    }

    private function requireShopIdForStaff(Request $request): int
    {
        $user = $request->user();
        if ($user && $user->isSuperAdmin()) {
            $shopId = app(ShopContext::class)->resolveEffectiveShopId();
            abort_unless($shopId !== null, 422, 'Select a shop context (X-Shop-Id) before managing staff.');

            return $shopId;
        }

        abort_unless($user && $user->shop_id !== null, 403, 'No shop assigned to this account.');

        return (int) $user->shop_id;
    }

    /** @return list<string> */
    private function searchTerms(Request $request): array
    {
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'searchTerms' => ['sometimes', 'array', 'max:21'],
            'searchTerms.*' => ['string', 'max:120'],
        ]);
        $terms = array_merge([$filters['search'] ?? ''], $filters['searchTerms'] ?? []);

        return array_values(array_slice(array_unique(array_filter(array_map(
            fn (string $term): string => trim($term),
            $terms
        ))), 0, 21));
    }
}
