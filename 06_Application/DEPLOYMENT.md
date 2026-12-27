# Deployment guide (step by step)

Target: **one Linux server (VPS) with Docker**, running PostgreSQL, the API, the web app and Caddy (automatic
HTTPS) with Docker Compose. Files: `Dockerfile`, `.dockerignore`, `deploy/docker-compose.yml`, `deploy/Caddyfile`,
`deploy/env.production.example`.

What was verified before handing over (2026-12-25, on the development machine):
`docker compose config` accepts the compose file; `npm run build` for the API and the web app succeeds;
the built API starts in production mode, answers `/api/v1/health` and sets `Secure` cookies.
**Not verified**: building the Docker images and running the stack (the Docker engine was not running on the
development machine), and a real deployment. Do steps 6–9 carefully and report any problem.

## 1. What you need

- A Linux server (Ubuntu 24.04 or similar) with 2 GB RAM or more and a public IP.
- A domain or subdomain (for example `stocklayer.yourname.com`) that you can point at the server.
- Docker Engine and the Docker Compose plugin on the server (install them from docs.docker.com).
- Ports 80 and 443 open in the server firewall.

## 2. Point the domain at the server

Create a DNS **A record**: `stocklayer.yourname.com → <server IP>`. Wait until `ping stocklayer.yourname.com`
shows the server IP. Caddy needs this to get the HTTPS certificate.

## 3. Get the code on the server

```bash
git clone <your repository URL> stocklayer
cd stocklayer
git checkout <the branch or tag to deploy>
```

## 4. Create the production settings

```bash
cp deploy/env.production.example deploy/.env.production
nano deploy/.env.production
```

Fill in:
- `DOMAIN`: your domain, without `https://`.
- `POSTGRES_PASSWORD`: a long random password.
- `SESSION_SECRET`: 32+ random characters, e.g. from `openssl rand -hex 32`.

`deploy/.env.production` is gitignored. Never commit it or paste it anywhere.

## 5. Build and start

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
```

The first build takes several minutes. Check that all four services run:

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production ps
```

## 6. Create the database tables

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production \
  run --rm api npx prisma migrate deploy
```

## 7. (Demo only) Load the demo accounts

Only for a demo or marking server, because the demo password is public:

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production \
  run --rm api npm run db:seed
```

For a real customer server, skip this and register the first organization at `/register`.
**Known gap**: there is no separate command to create only a Super Admin. The seed creates the Super Admin
*together with* the demo organizations (public password). Until a dedicated command exists, a real server has no
Super Admin, or the team must seed, change the Super Admin password at once (My account → Change password) and
suspend the three demo organizations in `/admin`.

## 8. Check the deployment

1. Open `https://<DOMAIN>/api/v1/health` → `{"status":"ok","database":"up",…}`.
2. Open `https://<DOMAIN>` → login page with a valid HTTPS lock.
3. Log in as `owner@dhakatraders.test` (demo) or register a new organization.
4. **Check the IP detection** (needed for the per-IP login limit): type a wrong password once, then log in as
   the Super Admin and open `/admin` → Failed logins. The IP shown must be **your own public IP**, not an address
   like `172.x.x.x`. If it shows a 172.x address, the web server does not forward the client IP: tell the team;
   do not set `TRUST_PROXY` to `true` as a workaround.
5. Check the logs for errors:
   `docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production logs --tail 100 api web`.

## 9. Emails

Emails are not sent: invite, reset and verification links appear in the API log
(`docker compose ... logs api`). For a demo this is expected. A real email provider needs a new mailer class
(see `apps/api/src/core/mail/dev-mailer.service.ts`).

## 10. Updating to a new version

```bash
git pull
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build
docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production run --rm api npx prisma migrate deploy
```

Take a backup before every update (`04_Architecture/backup-recovery.md`).

## 11. Security checklist for the server

- Only ports 22, 80 and 443 open; PostgreSQL and the API are not published (the compose file does not expose them).
- SSH with keys, not passwords.
- `deploy/.env.production` readable only by your user (`chmod 600`).
- Daily database backup copied off the server.
- After the demo, remove the demo organizations or change their passwords.

## 12. Other hosting platforms

Other platforms (Render, Railway, Fly.io and similar) can work if all of these hold:
- the web app and the API run on the same private network, and the browser only talks to the web origin;
- `API_URL` is set when the web app is **built**;
- HTTPS is on (cookies are `Secure` in production);
- `TRUST_PROXY` lists exactly the platform's proxy ranges (check step 8.4).

These platforms were not tested by Member 1.
