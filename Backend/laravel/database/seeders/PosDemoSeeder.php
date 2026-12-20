<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\Category;
use App\Models\User;
use Illuminate\Database\Seeder;

class PosDemoSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        User::query()->updateOrCreate(
            ['email' => 'admin@goodday.local'],
            [
                'name' => 'Goodday Manager',
                'password' => 'goodday123',
                'role' => 'admin',
                'active' => true,
            ],
        );

        $products = [
            ['coffee-01', 'Honey oat latte', 'Coffee', 'Espresso, oat milk & honey', 4.80, 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=85'],
            ['coffee-02', 'Iced vanilla cloud', 'Coffee', 'Cool, creamy, made with love', 5.20, 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=800&q=85'],
            ['coffee-03', 'Flat white', 'Coffee', 'A little coffee, a lot of care', 3.90, 'https://images.unsplash.com/photo-1442512595331-e89e73853f31?auto=format&fit=crop&w=800&q=85'],
            ['tea-01', 'Matcha slow-down', 'Tea', 'Ceremonial matcha & oat milk', 5.40, 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=800&q=85'],
            ['tea-02', 'Peach garden tea', 'Tea', 'Black tea with real peach', 4.20, 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=800&q=85'],
            ['bakery-01', 'Butter croissant', 'Bakery', 'Flaky layers, baked this morning', 3.50, 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=85'],
            ['bakery-02', 'Berry cream toast', 'Bakery', 'Sourdough, berries & soft cream', 6.50, 'https://images.unsplash.com/photo-1484723091739-30a097e8f929?auto=format&fit=crop&w=800&q=85'],
            ['treat-01', 'Little lemon cake', 'Treats', 'Bright, soft & just sweet enough', 4.40, 'https://images.unsplash.com/photo-1464305795204-6f5bbfc7fb81?auto=format&fit=crop&w=800&q=85'],
            ['cold-01', 'Strawberry lemonade', 'Cold drinks', 'Fresh strawberries & lemon', 4.60, 'https://images.unsplash.com/photo-1513558161293-cdaf765edfd7?auto=format&fit=crop&w=800&q=85'],
        ];

        foreach ($products as [$id, $name, $category, $description, $price, $image]) {
            Category::query()->firstOrCreate(
                ['name' => $category],
                ['id' => (string) \Illuminate\Support\Str::orderedUuid()],
            );
            Product::query()->updateOrCreate(
                ['id' => $id],
                compact('name', 'category', 'description', 'price', 'image') + ['available' => true],
            );
        }
    }
}
