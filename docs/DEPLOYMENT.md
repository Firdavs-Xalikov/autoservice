# Deployment

## Option A — Docker Compose (single host)

```bash
git clone <repo> && cd new
cp .env.example .env   # fill in real secrets
docker compose up -d --build
```

This starts postgres, redis, the backup cron, and (if you add the app services) the API + web. For a production compose, build the images and add `backend`/`web` services:

```yaml
services:
  backend:
    build:
      context: .
      dockerfile: apps/backend/Dockerfile
    env_file: .env
    depends_on: [postgres, redis]
    ports: ["3000:3000"]
  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    ports: ["80:80"]
```

The web nginx config proxies `/api` → `$BACKEND_URL` (default `http://backend:3000`) and listens on `$PORT` (default 80).

## Option B — Platform deploys

- **Backend**: any Node 20 host. Run `npm ci`, `npx prisma migrate deploy`, `npm run build -w apps/backend`, `node apps/backend/dist/main.js`. Provide all env vars from `.env.example`.
- **Frontend**: static build (`npm run build -w apps/web`) → serve `apps/web/dist` via nginx/CDN. Set the API base via the `/api` proxy or `VITE_API_URL` at build time.

## Post-deploy checklist

1. `prisma migrate deploy` (runs automatically in the backend Dockerfile CMD).
2. Seed only once for demo: `npx prisma db seed` — **skip in production** or change all passwords immediately.
3. Verify `/api/docs` loads, login works, Telegram bot responds.
4. Put TLS in front (Caddy/nginx/Cloudflare).

## Known limitations

- Excel import is `.xlsx` only (first worksheet, header row required).
- Telegram uses long polling — outbound internet access to `api.telegram.org` required.
- No multi-branch/warehouse-location support; single inventory location.
- Reports are computed on read; very large datasets may need materialized views later.
