<p align="center"><a href="https://laravel.com" target="_blank"><img src="https://raw.githubusercontent.com/laravel/art/master/logo-lockup/5%20SVG/2%20CMYK/1%20Full%20Color/laravel-logolockup-cmyk-red.svg" width="400" alt="Laravel Logo"></a></p>

<p align="center">
<a href="https://github.com/laravel/framework/actions"><img src="https://github.com/laravel/framework/workflows/tests/badge.svg" alt="Build Status"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/dt/laravel/framework" alt="Total Downloads"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/v/laravel/framework" alt="Latest Stable Version"></a>
<a href="https://packagist.org/packages/laravel/framework"><img src="https://img.shields.io/packagist/l/laravel/framework" alt="License"></a>
</p>

## Goodday Cafe POS API

The Laravel API is used by the React app in `../../Frontend`. It stores staff, products, shifts, orders, order items, and cafe settings in the configured Laravel database.

### Start locally

From this directory, copy `.env.example` to `.env`, configure `DB_*` if needed, and run:

```bash
php artisan key:generate
php artisan migrate --seed
php artisan storage:link
php artisan serve --host 127.0.0.1 --port 8000
```

The demo manager account is `admin@goodday.local` / `goodday123`. Change or remove these demo credentials before exposing the app publicly.

In `../../Frontend`, copy `.env.example` to `.env` and run:

```bash
npm run dev
```

`VITE_API_URL` defaults to `http://127.0.0.1:8000/api`. Set `FRONTEND_URL` in the Laravel environment to the frontend origin(s) when using different hosts.

### Main endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/login` | Sign in and receive a Sanctum bearer token |
| `PUT` | `/api/profile` | Update the signed-in manager's name, email, or password |
| `POST`, `DELETE` | `/api/profile/photo` | Upload or remove the signed-in admin/cashier's profile picture |
| `GET` | `/api/menu` | Public menu for online orders |
| `POST` | `/api/orders` | Create an online order or authenticated counter order |
| `GET` | `/api/bootstrap` | Load the signed-in user's POS data |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/products` | Manage products (manager for writes) |
| `GET`, `POST`, `PUT`, `DELETE` | `/api/promotions` | Manage product percentage promotions (manager only) |
| `GET` | `/api/exports/promotions` | Stream promotions and product assignments as CSV (manager only) |
| `GET` | `/api/orders` | List all orders for managers; cashiers see orders from today only |
| `GET` | `/api/exports/products` | Stream all products as a CSV file |
| `GET` | `/api/exports/orders` | Stream orders and line items (cashiers are limited to today) |
| `PUT`, `DELETE` | `/api/orders/{orderId}` | Edit or remove an order (manager only) |
| `GET` | `/api/cashiers` | List cashier accounts (manager only) |
| `GET` | `/api/exports/cashiers` | Stream cashier accounts as a CSV file (manager only) |
| `GET` | `/api/reports?date=YYYY-MM-DD` | Load daily sales aggregates and recent orders |
| `GET` | `/api/exports/reports?date=YYYY-MM-DD` | Stream all orders for the selected report date as CSV (manager only) |
| `POST` | `/api/shifts/open`, `/api/shifts/close` | Manage cashier shifts |
| `POST`, `PUT`, `DELETE` | `/api/cashiers` | Manage cashier accounts (manager only) |

Promotions apply immediately while active and must be disabled manually after the special day or event. A product can only belong to one active promotion at a time.
| `PUT` | `/api/settings` | Save cafe settings (manager only) |
| `POST` | `/api/logout` | Revoke the current bearer token |

Protected endpoints require `Authorization: Bearer <token>`. Order totals are calculated by the API using current product prices.

The products, orders, and cashier list endpoints return 10 records per page, newest-created first. Cashiers can only view today's orders; managers can browse the full order history. The reports endpoint also paginates its order list at 10 records per page while calculating totals across all orders for the selected date. Pass `page` and optional `search` query parameters to browse and filter the searchable tables.

The frontend can print the current table page and export every matching data type as a streamed CSV. Report exports are limited to the selected date. Order exports include one row per order item and repeat order totals for each line; cashier exports never include passwords.

## About Laravel

Laravel is a web application framework with expressive, elegant syntax. We believe development must be an enjoyable and creative experience to be truly fulfilling. Laravel takes the pain out of development by easing common tasks used in many web projects, such as:

- [Simple, fast routing engine](https://laravel.com/docs/routing).
- [Powerful dependency injection container](https://laravel.com/docs/container).
- Multiple back-ends for [session](https://laravel.com/docs/session) and [cache](https://laravel.com/docs/cache) storage.
- Expressive, intuitive [database ORM](https://laravel.com/docs/eloquent).
- Database agnostic [schema migrations](https://laravel.com/docs/migrations).
- [Robust background job processing](https://laravel.com/docs/queues).
- [Real-time event broadcasting](https://laravel.com/docs/broadcasting).

Laravel is accessible, powerful, and provides tools required for large, robust applications.

## Learning Laravel

Laravel has the most extensive and thorough [documentation](https://laravel.com/docs) and video tutorial library of all modern web application frameworks, making it a breeze to get started with the framework.

In addition, [Laracasts](https://laracasts.com) contains thousands of video tutorials on a range of topics including Laravel, modern PHP, unit testing, and JavaScript. Boost your skills by digging into our comprehensive video library.

You can also watch bite-sized lessons with real-world projects on [Laravel Learn](https://laravel.com/learn), where you will be guided through building a Laravel application from scratch while learning PHP fundamentals.

## Agentic Development

Laravel's predictable structure and conventions make it ideal for AI coding agents like Claude Code, Cursor, and GitHub Copilot. Install [Laravel Boost](https://laravel.com/docs/ai) to supercharge your AI workflow:

```bash
composer require laravel/boost --dev

php artisan boost:install
```

Boost provides your agent 15+ tools and skills that help agents build Laravel applications while following best practices.

## Contributing

Thank you for considering contributing to the Laravel framework! The contribution guide can be found in the [Laravel documentation](https://laravel.com/docs/contributions).

## Code of Conduct

In order to ensure that the Laravel community is welcoming to all, please review and abide by the [Code of Conduct](https://laravel.com/docs/contributions#code-of-conduct).

## Security Vulnerabilities

If you discover a security vulnerability within Laravel, please send an e-mail to Taylor Otwell via [taylor@laravel.com](mailto:taylor@laravel.com). All security vulnerabilities will be promptly addressed.

## License

The Laravel framework is open-sourced software licensed under the [MIT license](https://opensource.org/licenses/MIT).
