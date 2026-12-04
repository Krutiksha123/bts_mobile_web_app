# Running BuildINT One in production

The server runs as four Docker containers started from `docker-compose.prod.yml`:
`db` (PostgreSQL 16), `api` (NestJS), `web` (nginx serving the portal and forwarding `/api` to the API)
and `backup` (nightly database and file backups).

All commands below run from the repository folder on the server. To keep them short:

```bash
alias dc='docker compose -f docker-compose.prod.yml --env-file .env.production'
```

## First deployment

1. Install Docker with the Compose plugin.
2. `cp deploy/production.env.example .env.production` and fill it in. Generate each secret with
   `openssl rand -hex 32`. The API refuses to start in production if `JWT_ACCESS_SECRET` or
   `JWT_REFRESH_SECRET` is shorter than 32 characters, still says `change-me`, or both are the same.
3. `dc up -d --build`. Database migrations run automatically every time the API starts.
4. First time only: `dc exec api pnpm db:seed` creates the roles, permissions, leave types and the first
   admin (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`). Do not set `SEED_DEMO` on a real server.
5. Put HTTPS in front of port 80 (`WEB_PORT`): a cloud load balancer, Caddy, or certbot with nginx.
6. Build the Android app against `https://YOUR-SERVER/api/v1` (see `GETTING-STARTED.md`, step 3).

## Updating

```bash
git pull
dc up -d --build          # rebuilds, runs new migrations, restarts api and web
dc logs -f api            # watch it come up
```

Take a manual backup first (below) when a release contains a database migration.

## Health and monitoring

`GET https://YOUR-SERVER/api/v1/health` returns HTTP 200 with:

```json
{ "status": "ok", "version": "…", "uptimeSeconds": 5123,
  "checks": { "database": "ok", "scheduler": "ok", "schedulerLastRun": "…", "email": "configured", "push": "configured" } }
```

It returns **503** with `status: "degraded"` when the database is unreachable, or when the scheduler
(leave accrual, absence marking, reminders, scheduled reports) has not run for 30 minutes.
`scheduler: "failing"` means the last run threw an error: check `dc logs api`.
The response holds no personal data, so an external uptime monitor can poll it every 5 minutes.

Logs: `dc logs --since 1h api`. Every approval, edit, role change and deletion is also in the
Audit log page in the web portal.

## Backups

The `backup` container runs `scripts/backup.sh` once a day. Each run writes
`db-<UTC time>.dump` (pg_dump custom format) and `uploads-<UTC time>.tar.gz` to the `backups` volume,
and deletes copies older than `BACKUP_KEEP_DAYS` (default 14).

```bash
dc exec backup ls -lh /backups                 # check the latest backup
dc exec backup sh /scripts/backup.sh           # take one now
dc cp backup:/backups ./backups-copy           # copy them off the container; then off the server
```

A backup on the same disk does not survive losing the server. Copy `./backups-copy` to other storage
(object storage, another machine) at least weekly.

## Restore

Restoring **replaces** the current data. Stop the API first so nobody writes during the restore.

```bash
dc stop api
dc exec backup sh /scripts/restore.sh /backups/db-YYYYMMDD-HHMMSS.dump /backups/uploads-YYYYMMDD-HHMMSS.tar.gz
dc start api
```

To test a backup without touching live data, restore it into a spare database:

```bash
dc exec db createdb -U bts restore_test
dc exec -e DATABASE_URL=postgresql://bts:PASSWORD@db:5432/restore_test backup \
  sh /scripts/restore.sh /backups/db-YYYYMMDD-HHMMSS.dump
dc exec db psql -U bts -d restore_test -c 'select count(*) from employees;'
dc exec db dropdb -U bts restore_test
```

## Browser tests

`pnpm test:ui` runs the Playwright browser tests for the main journey of each role against a local
API and portal with the demo seed (see `README.md`). CI runs them on every pull request.
