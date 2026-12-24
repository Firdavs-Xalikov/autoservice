# Administrator Guide

## Roles & permissions

Seven roles ship with sensible defaults (see `apps/backend/src/common/permissions.ts`):

| Role | Key abilities |
|------|---------------|
| Super Admin | Everything (`*` wildcard) |
| Owner | All business operations, no user/role writes |
| Manager | Sales, repairs, customers, read finance |
| Accountant | Finance, expenses, debts, salaries, reports/export |
| Cashier | POS sales, customers, view repairs |
| Mechanic | View customers/products, update own repair orders |
| Warehouse Manager | Products, categories, suppliers, stock adjustments |

Permissions are enforced **server-side** on every endpoint via `@RequirePermissions(...)`. Adjust a role's permission list in the DB (`Role.permissions` array) or via `PUT /api/roles/:name/permissions`.

## Creating users

**Employees → Add user** creates a login. Then **Add employee** links a user profile (position, hire date, salary) used for payroll and performance stats.

## Telegram bot

1. Create a bot with [@BotFather](https://t.me/BotFather) → get `TELEGRAM_BOT_TOKEN`.
2. Set `TELEGRAM_ENABLED=true` and the token in `.env`, restart the backend.
3. Send `/start` to your bot — it replies with your **chat ID**.
4. Add that chat ID under **Settings → Telegram → Allowed chat IDs** (comma-separated for multiple).
5. Only listed chat IDs can run commands: `/today /sales /profit /expenses /stock /orders /debts /report`.

The bot also pushes: new repair orders, completed orders, daily financial report (21:00 Tashkent), and low-stock/debt alerts to authorized chats.

## Audit log

Every create/update/delete/login/export is recorded in `AuditLog` (user, action, entity, metadata, IP). Query via `GET /api/audit-logs` (requires `audit.read`).

## Security checklist

- [ ] Change all `.env` secrets (`JWT_*`, `POSTGRES_PASSWORD`)
- [ ] Set `NODE_ENV=production`
- [ ] Restrict `CORS_ORIGINS` to your frontend domain
- [ ] Terminate TLS in front of the API (nginx/traefik)
- [ ] Keep `TELEGRAM_ENABLED=false` if unused
- [ ] Review role permissions regularly
