# Security Policy

## Supported Versions

Security updates are maintained for the current production branch of **POS_System_React_Laravel**.

| Version | Supported |
| ------- | --------- |
| `main` (current production) | Supported |
| Older commits / archived forks | Not supported |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report security issues privately through one of the following channels:

1. **GitHub Security Advisories** — Open a private advisory in this repository's **Security** tab.
2. **Direct Maintainer / Super Admin Contact** — Contact the repository owner or platform Super Admin privately with the affected route/component, reproduction steps, and potential impact.

### Response Expectations

- **Initial acknowledgment**: Within 3 business days.
- **Triage & status update**: Within 7 business days once reproduced.
- **Fix & disclosure**: Coordinated after a patch is deployed to production.

## Operational Security Checklist

- Keep all secrets (`KHQR_WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `MONITOR_INGEST_TOKEN`, `SMS_WEBHOOK_TOKEN`, `ERROR_ALERT_TELEGRAM_BOT_TOKEN`, `APP_KEY`) exclusively in server environment variables — never commit them to source control.
- Rotate `MONITOR_INGEST_TOKEN` and webhook secrets periodically, and always require `KHQR_WEBHOOK_SECRET` in production (the KHQR webhook fails closed with HTTP `503` when unset).
- Read environment variables through `config(...)` in Laravel application code so `php artisan config:cache` works safely in production.
- Scope tenant exports and lookups by `shop_id` (and `X-Shop-Id` / `?shop=<slug>` when accessed across shops by authorized support or monitoring tools).
