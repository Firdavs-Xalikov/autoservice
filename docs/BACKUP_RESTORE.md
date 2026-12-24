# Backup & Restore

## Automated backups

`docker-compose.yml` includes a `backup` service (`prodrigestivill/postgres-backup-local`) that runs a nightly `pg_dump` (default schedule `0 0 3 * * *` — 03:00 daily) and writes compressed SQL dumps to `./backups/` on the host. `BACKUP_KEEP_DAYS` controls retention (default 14 days). Change the cron via `BACKUP_SCHEDULE` in `.env`.

Verify backups exist:

```bash
ls -lh backups/
```

## Manual backup

```bash
docker compose exec postgres pg_dump -U autoservice autoservice | gzip > backups/manual-$(date +%F).sql.gz
```

## Restore

```bash
./docker/restore.sh backups/2026-12-24.sql.gz
```

The script detects `.gz` files automatically and pipes them into `psql` inside the postgres container. It reads DB credentials from `.env`.

> ⚠️ Restoring overwrites data. Take a fresh backup first if the database is live.

## What is backed up

Everything in the `autoservice` database: users, products, sales, repair orders, payments, expenses, debts, audit logs, settings. Uploaded files: none — the app stores no binary uploads (Excel imports are processed in memory).
