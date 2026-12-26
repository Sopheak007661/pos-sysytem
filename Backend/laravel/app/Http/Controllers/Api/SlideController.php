<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Slide;
use App\Support\ShopContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SlideController extends Controller
{
    public function index(): JsonResponse
    {
        $slides = Slide::query()
            ->orderBy('sort_order')
            ->orderByDesc('created_at')
            ->get()
            ->map(fn (Slide $slide): array => $this->present($slide));

        return response()->json(['data' => $slides]);
    }

    public function store(Request $request): JsonResponse
    {
        $shopId = app(ShopContext::class)->resolveEffectiveShopId();
        abort_unless($shopId !== null, 422, 'Select a shop before creating a slide.');

        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'imageUrl' => ['required', 'url:http,https', 'max:2048'],
            'linkUrl' => ['nullable', 'url:http,https', 'max:2048'],
            'sortOrder' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'active' => ['sometimes', 'boolean'],
        ]);

        $slide = Slide::query()->create([
            'id' => (string) Str::orderedUuid(),
            'shop_id' => $shopId,
            'title' => $data['title'],
            'image_url' => $data['imageUrl'],
            'link_url' => $data['linkUrl'] ?? null,
            'sort_order' => (int) ($data['sortOrder'] ?? 0),
            'active' => (bool) ($data['active'] ?? true),
        ]);

        return response()->json($this->present($slide), 201);
    }

    public function update(Request $request, string $slideId): JsonResponse
    {
        $slide = Slide::query()->findOrFail($slideId);

        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:120'],
            'imageUrl' => ['sometimes', 'required', 'url:http,https', 'max:2048'],
            'linkUrl' => ['nullable', 'url:http,https', 'max:2048'],
            'sortOrder' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'active' => ['sometimes', 'boolean'],
        ]);

        $updates = [];
        if (array_key_exists('title', $data)) {
            $updates['title'] = $data['title'];
        }
        if (array_key_exists('imageUrl', $data)) {
            $updates['image_url'] = $data['imageUrl'];
        }
        if (array_key_exists('linkUrl', $data)) {
            $updates['link_url'] = $data['linkUrl'];
        }
        if (array_key_exists('sortOrder', $data)) {
            $updates['sort_order'] = (int) ($data['sortOrder'] ?? 0);
        }
        if (array_key_exists('active', $data)) {
            $updates['active'] = (bool) $data['active'];
        }

        $slide->update($updates);

        return response()->json($this->present($slide->refresh()));
    }

    public function destroy(string $slideId): JsonResponse
    {
        $slide = Slide::query()->findOrFail($slideId);
        $slide->delete();

        return response()->json(['message' => 'Slide removed.']);
    }

    /** @return array<string, mixed> */
    private function present(Slide $slide): array
    {
        return [
            'id' => $slide->id,
            'title' => $slide->title,
            'imageUrl' => $slide->image_url,
            'linkUrl' => $slide->link_url,
            'sortOrder' => (int) $slide->sort_order,
            'active' => (bool) $slide->active,
            'createdAt' => $slide->created_at?->toISOString(),
            'updatedAt' => $slide->updated_at?->toISOString(),
        ];
    }
}
