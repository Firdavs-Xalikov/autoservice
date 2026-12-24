# Auto Service & Spare Parts Management System

Production-ready web application for managing an auto repair workshop and spare parts business. Built for Uzbekistan (UZS currency, `Asia/Tashkent` timezone, Uzbek/Russian UI).

## Tech stack

| Layer    | Technology |
|----------|-----------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts, i18next |
| Backend  | NestJS 10, TypeScript, REST API, Swagger (`/api/docs`), JWT auth, RBAC |
| Database | PostgreSQL 16, Prisma ORM, Redis |
| Infra    | Docker, Docker Compose, GitHub Actions, Telegram Bot (grammY) |

## Quick start (development)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# edit .env — set POSTGRES_PASSWORD and JWT secrets (openssl rand -hex 32)

# 3. Start PostgreSQL + Redis + backup container
docker compose up -d

# 4. Run database migrations and seed demo data
npm run db:generate
npm run db:migrate
npm run db:seed

# 5. Start backend and frontend (two terminals)
npm run dev:backend   # http://localhost:3000/api — Swagger at /api/docs
npm run dev:web       # http://localhost:5173
```

### Demo accounts (seed data)

| Email | Password | Role |
|-------|----------|------|
| admin@autoservice.uz | Admin123! | Super Admin |
| owner@autoservice.uz | Owner123! | Owner |
| manager@autoservice.uz | Manager123! | Manager |
| accountant@autoservice.uz | Account123! | Accountant |
| cashier@autoservice.uz | Cashier123! | Cashier |
| mechanic@autoservice.uz | Mechanic123! | Mechanic |
| warehouse@autoservice.uz | Warehouse123! | Warehouse Manager |

> Demo passwords are for local development only — change them before any real deployment.

## Project structure

```
apps/
  backend/          NestJS API (modules: auth, users, customers, inventory, sales, repairs, finance, dashboard, telegram, settings, audit)
    prisma/         schema.prisma, migrations/, seed.ts
  web/              React SPA (pages: dashboard, POS, products, repairs, customers, finance, employees, settings)
docker/             restore.sh
docs/               USER_GUIDE.md, ADMIN_GUIDE.md, BACKUP_RESTORE.md
.github/workflows/  CI pipeline
docker-compose.yml  postgres + redis + automated backups
```

## Testing

```bash
npm test -w apps/backend   # unit + API tests (requires postgres running + migrations applied)
```

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Dockerfiles are provided for both apps; the frontend image is served by nginx and proxies `/api` to the backend.

## Documentation

- [User guide](docs/USER_GUIDE.md) — day-to-day usage for staff
- [Admin guide](docs/ADMIN_GUIDE.md) — roles, permissions, Telegram setup, settings
- [Backup & restore](docs/BACKUP_RESTORE.md) — automated backups and restoration
- [Deployment](docs/DEPLOYMENT.md) — production deployment

## Environment variables

See [.env.example](.env.example). Never commit `.env` or real secrets.
