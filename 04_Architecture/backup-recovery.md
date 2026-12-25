# Backup and recovery plan

Status: **plan and commands only**. No production system exists yet, so no backup has been taken or restored
in production. The commands are standard PostgreSQL tools (`pg_dump`, `pg_restore`).

## 1. What must be protected

| Data | Where | Loss impact |
|---|---|---|
| All business and platform data | PostgreSQL database `stocklayer` | Critical |
| Secrets (`SESSION_SECRET`, database password) | Server environment / `deploy/.env.production` | High (keep a copy in the team's password manager) |
| TLS certificates | Caddy volume `caddy-data` | Low (Caddy gets new ones automatically) |
| Application code | Git repository | Low (rebuild from Git) |

## 2. Targets (demo / small-business level)

- **RPO** (maximum data loss): 24 hours with daily dumps; lower it by running dumps more often.
- **RTO** (time to restore service): about 1 hour (new server + restore the latest dump).
- Keep 7 daily and 4 weekly dumps; store at least one copy **off the server** (another machine or storage bucket).

## 3. Taking a backup

Docker Compose deployment (from the repository root on the server):

```bash
mkdir -p backups
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production \
  exec -T db pg_dump -U stocklayer -d stocklayer -Fc > backups/stocklayer-$(date +%F).dump
```

Local development database (PowerShell or bash, PostgreSQL tools installed):

```bash
pg_dump -h localhost -U postgres -d stocklayer -Fc -f stocklayer-YYYY-MM-DD.dump
```

Automate the Compose command with a daily cron job on the server and copy the file off the server afterwards.

## 4. Restoring

1. **Practise first on a copy**: restore into a new, empty database (for example `stocklayer_restore`) and check it
   before touching production.
2. Stop the API so no writes happen: `docker compose ... stop api web`.
3. Restore:
   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production \
     exec -T db pg_restore -U stocklayer -d stocklayer --clean --if-exists < backups/stocklayer-YYYY-MM-DD.dump
   ```
4. Run pending migrations (no-op if the dump is current): `docker compose ... run --rm api npx prisma migrate deploy`.
5. Start again: `docker compose ... start api web`, then check `GET /api/v1/health` and log in with an Owner.
6. Write what happened in the audit/incident notes (time, dump used, data window lost).

## 5. Recovery checks (after any restore)

- `GET /api/v1/health` returns `"database":"up"`.
- Organization count and latest audit rows are what you expect for the dump time.
- Log in as an organization Owner and as the Super Admin.
- All users must log in again if sessions were older than the dump; that is expected.

## 6. Other failure cases

| Case | Response |
|---|---|
| Bad deployment | Re-deploy the previous Git commit (`git checkout <tag>` then `docker compose up -d --build`). Migrations are forward-only, so test them on a copy of the database first. |
| Accidental data change by a user | Use the audit log to see who/what/when; restore the dump into a separate database and copy back only the needed rows. |
| Tenant security incident | Suspend the organization in `/admin` (revokes its sessions), review the audit log and login attempts, reset affected passwords (a reset revokes all of that user's sessions). |
| Lost `SESSION_SECRET` | Set a new 32+ character value. Nothing breaks: it is validated at startup but not used for signing today (sessions and CSRF tokens are random values). |
