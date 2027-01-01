<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->managerOnly($request);

        return response()->json(Category::query()->orderBy('name')->get()->map(
            fn (Category $category): array => $this->categoryData($category)
        ));
    }

    public function store(Request $request): JsonResponse
    {
        $this->managerOnly($request);
        $data = $this->validatedCategory($request);
        $image = $this->storeImage($request);
        $category = Category::query()->create([
            'id' => (string) Str::orderedUuid(),
            'name' => $data['name'],
            'image' => $image,
        ]);

        return response()->json($this->categoryData($category), 201);
    }

    public function update(Request $request, string $categoryId): JsonResponse
    {
        $this->managerOnly($request);
        $category = Category::query()->findOrFail($categoryId);
        $data = $this->validatedCategory($request, $category);
        $oldName = $category->name;
        $oldImage = $category->image;
        $image = $this->storeImage($request) ?? ($data['imageUrl'] ?? $oldImage);

        DB::transaction(function () use ($category, $data, $oldName, $image): void {
            $category->update(['name' => $data['name'], 'image' => $image]);
            if ($oldName !== $data['name']) {
                Product::query()->where('category', $oldName)->update(['category' => $data['name']]);
            }
        });

        $this->deleteStoredImage($oldImage, $image);

        return response()->json($this->categoryData($category->refresh()));
    }

    public function destroy(Request $request, string $categoryId): JsonResponse
    {
        $this->managerOnly($request);
        $category = Category::query()->findOrFail($categoryId);
        if (Product::query()->where('category', $category->name)->exists()) {
            return response()->json(['message' => 'Move or delete this category’s products before deleting the category.'], 422);
        }

        $image = $category->image;
        $category->delete();
        $this->deleteStoredImage($image, null);

        return response()->json(['message' => 'Category deleted.']);
    }

    private function validatedCategory(Request $request, ?Category $category = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:40', Rule::unique('categories', 'name')->ignore($category?->id)],
            'imageUrl' => ['nullable', 'url:http,https', 'max:2048'],
            'image' => ['nullable', 'image', 'mimes:jpeg,png,webp', 'max:2048'],
        ]);

        if (! $category && ! $request->hasFile('image') && blank($data['imageUrl'] ?? null)) {
            abort(422, 'Choose a category image file or provide an image URL.');
        }

        return $data;
    }

    private function storeImage(Request $request): ?string
    {
        if (! $request->hasFile('image')) {
            return null;
        }

        $path = $request->file('image')->store('categories', 'public');
        if (! $path) {
            throw new \RuntimeException('Unable to save the category image.');
        }

        return $path;
    }

    private function deleteStoredImage(?string $oldImage, ?string $newImage): void
    {
        if ($oldImage && $oldImage !== $newImage && ! str_starts_with($oldImage, 'http') && ! Storage::disk('public')->delete($oldImage)) {
            Log::warning('Unable to delete the previous category image.', ['path' => $oldImage]);
        }
    }

    public function categoryData(Category $category): array
    {
        $image = $category->image;

        return [
            'id' => $category->id,
            'name' => $category->name,
            'image' => $image && ! str_starts_with($image, 'http') ? '/storage/'.ltrim($image, '/') : $image,
            'productCount' => $category->products()->count(),
            'createdAt' => $category->created_at?->toISOString(),
            'updatedAt' => $category->updated_at?->toISOString(),
        ];
    }

    private function managerOnly(Request $request): void
    {
        abort_unless(in_array($request->user()?->role, ['admin', 'super_admin'], true), 403, 'Only a manager can manage categories.');
    }
}
