<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CafeOrder;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Promotion;
use App\Models\User;
use App\Support\CafeTime;
use App\Support\ShopContext;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class RecordExportController extends Controller
{
    public function products(Request $request): StreamedResponse
    {
        $this->managerOnly($request);
        $filters = $request->validate([
            'category' => ['sometimes', 'nullable', 'string', 'max:40'],
        ]);
        $category = trim((string) ($filters['category'] ?? ''));
        $rows = Product::query()
            ->when($category !== '', fn ($query) => $query->where('category', $category))
            ->lazyById(500)
            ->map(static fn (Product $product): array => [
                $product->id,
                $product->name,
                $product->category,
                $product->description,
                $product->price,
                $product->image,
                $product->available ? 'true' : 'false',
                $product->created_at?->toISOString(),
                $product->updated_at?->toISOString(),
            ]);

        return $this->csvDownload($category === '' ? 'products.csv' : 'products-'.Str::slug($category).'.csv', [
            'id', 'name', 'category', 'description', 'price', 'image_url', 'available', 'created_at', 'updated_at',
        ], $rows);
    }

    public function cashiers(Request $request): StreamedResponse
    {
        $this->managerOnly($request);
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        abort_unless($shopId !== null || $request->user()?->role === 'super_admin', 403, 'Active shop not found.');
        $rows = User::query()
            ->where('role', 'cashier')
            ->when($shopId !== null, fn ($query) => $query->where('shop_id', $shopId))
            ->lazyById(500)
            ->map(static fn (User $cashier): array => [
            $cashier->id,
            $cashier->name,
            $cashier->email,
            $cashier->role,
            $cashier->active ? 'true' : 'false',
            $cashier->created_at?->toISOString(),
            $cashier->updated_at?->toISOString(),
        ]);

        return $this->csvDownload('cashiers.csv', [
            'id', 'name', 'email', 'role', 'active', 'created_at', 'updated_at',
        ], $rows);
    }

    public function promotions(Request $request): StreamedResponse
    {
        $this->managerOnly($request);
        $promotions = Promotion::query()->with('products')->lazyById(100);
        $rows = (function () use ($promotions): \Generator {
            foreach ($promotions as $promotion) {
                if ($promotion->products->isEmpty()) {
                    yield $this->promotionRow($promotion, null);

                    continue;
                }

                foreach ($promotion->products as $product) {
                    yield $this->promotionRow($promotion, $product);
                }
            }
        })();

        return $this->csvDownload('promotions.csv', [
            'id', 'name', 'discount_percent', 'active', 'product_id', 'product_name', 'product_price',
            'product_available', 'created_at', 'updated_at',
        ], $rows);
    }

    public function orders(Request $request): StreamedResponse
    {
        $query = CafeOrder::query();
        if (! in_array($request->user()?->role, ['admin', 'super_admin'], true)) {
            [$todayStart, $tomorrowStart] = app(CafeTime::class)->utcBoundsForDate();
            $query->where('created_at', '>=', $todayStart)
                ->where('created_at', '<', $tomorrowStart);
        }
        $orders = $query->with('items.product')->lazyById(250);
        $rows = (function () use ($orders): \Generator {
            foreach ($orders as $order) {
                if ($order->items->isEmpty()) {
                    yield $this->orderRow($order, null);

                    continue;
                }

                foreach ($order->items as $item) {
                    yield $this->orderRow($order, $item);
                }
            }
        })();

        return $this->csvDownload('orders.csv', [
            'id', 'invoice', 'created_at', 'updated_at', 'user_id', 'shift_id', 'customer_name', 'customer_phone',
            'cashier_name', 'payment_method', 'order_type', 'status', 'subtotal', 'tax', 'total',
            'item_id', 'order_item_order_id', 'product_id', 'item_name', 'unit_price', 'original_price',
            'promotion_name', 'discount_percent', 'current_product_price',
            'quantity', 'line_total', 'item_created_at', 'item_updated_at',
        ], $rows);
    }

    public function report(Request $request): StreamedResponse
    {
        $this->managerOnly($request);
        $data = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'endDate' => ['nullable', 'date_format:Y-m-d'],
        ]);
        $today = now(config('app.cafe_timezone', 'Asia/Bangkok'))->format('Y-m-d');
        $startDate = $data['startDate'] ?? $data['date'] ?? $today;
        $endDate = $data['endDate'] ?? $data['date'] ?? $startDate;
        if ($startDate > $endDate) {
            [$startDate, $endDate] = [$endDate, $startDate];
        }
        [$rangeStart, $rangeEndExclusive] = app(CafeTime::class)->utcBoundsForDateRange($startDate, $endDate);
        $orders = CafeOrder::query()
            ->where('created_at', '>=', $rangeStart)
            ->where('created_at', '<', $rangeEndExclusive)
            ->with('items.product')
            ->lazyById(250);
        $rows = (function () use ($orders): \Generator {
            foreach ($orders as $order) {
                if ($order->items->isEmpty()) {
                    yield $this->orderRow($order, null);

                    continue;
                }

                foreach ($order->items as $item) {
                    yield $this->orderRow($order, $item);
                }
            }
        })();

        $filename = $startDate === $endDate
            ? "orders-{$startDate}.csv"
            : "orders-{$startDate}-to-{$endDate}.csv";

        return $this->csvDownload($filename, [
            'id', 'invoice', 'created_at', 'updated_at', 'user_id', 'shift_id', 'customer_name', 'customer_phone',
            'cashier_name', 'payment_method', 'order_type', 'status', 'subtotal', 'tax', 'total',
            'item_id', 'order_item_order_id', 'product_id', 'item_name', 'unit_price', 'original_price',
            'promotion_name', 'discount_percent', 'current_product_price',
            'quantity', 'line_total', 'item_created_at', 'item_updated_at',
        ], $rows);
    }

    /**
     * @return array<int, mixed>
     */
    private function orderRow(CafeOrder $order, ?OrderItem $item): array
    {
        return [
            $order->id,
            $order->invoice,
            $order->created_at?->toISOString(),
            $order->updated_at?->toISOString(),
            $order->user_id,
            $order->shift_id,
            $order->customer_name,
            $order->customer_phone,
            $order->cashier_name,
            $order->payment_method,
            $order->order_type,
            $order->status,
            $order->subtotal,
            $order->tax,
            $order->total,
            $item?->id,
            $item?->order_id,
            $item?->product_id,
            $item?->name,
            $item?->price,
            $item?->original_price ?? $item?->price,
            $item?->promotion_name,
            $item?->discount_percent,
            $item?->product?->price,
            $item?->quantity,
            $item ? $item->price * $item->quantity : null,
            $item?->created_at?->toISOString(),
            $item?->updated_at?->toISOString(),
        ];
    }

    /**
     * @return array<int, mixed>
     */
    private function promotionRow(Promotion $promotion, ?Product $product): array
    {
        return [
            $promotion->id,
            $promotion->name,
            $promotion->discount_percent,
            $promotion->active ? 'true' : 'false',
            $product?->id,
            $product?->name,
            $product?->price,
            $product ? ($product->available ? 'true' : 'false') : null,
            $promotion->created_at?->toISOString(),
            $promotion->updated_at?->toISOString(),
        ];
    }

    /**
     * @param  iterable<array<int, mixed>>  $rows
     */
    private function csvDownload(string $filename, array $headers, iterable $rows): StreamedResponse
    {
        return response()->streamDownload(function () use ($headers, $rows): void {
            $output = fopen('php://output', 'wb');
            if ($output === false) {
                throw new RuntimeException('Unable to open the CSV output stream.');
            }

            try {
                if (fwrite($output, "\xEF\xBB\xBF") === false || fputcsv($output, $headers, ',', '"', '\\') === false) {
                    throw new RuntimeException('Unable to write the CSV header.');
                }

                foreach ($rows as $row) {
                    $safeRow = array_map(fn (mixed $value): mixed => $this->safeCsvCell($value), $row);
                    if (fputcsv($output, $safeRow, ',', '"', '\\') === false) {
                        throw new RuntimeException('Unable to write a CSV record.');
                    }
                }
            } finally {
                fclose($output);
            }
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function safeCsvCell(mixed $value): mixed
    {
        if (is_string($value) && preg_match('/^[\t\r\n ]*[=+\-@]/', $value) === 1) {
            return "'{$value}";
        }

        return $value ?? '';
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can access that page.');
    }
}
