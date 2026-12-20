# Deployment - Cloudflare (web) + Render (API) + Supabase (Postgres)

Target architecture:

```
Cloudflare Pages/Workers  ->  Render web service  ->  Supabase PostgreSQL
(Next.js console)             (NestJS API)            (managed DB)
```

All commands run from the repository root unless stated.

## 1. Supabase (database)

1. Create a project at https://supabase.com (free plan).
2. From Project settings -> Database, copy:
   - **Connection pooling** URL (port 6543) for the API runtime. Append `?pgbouncer=true` when the
     driver needs it: `postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true`
   - **Direct connection** URL (port 5432) for migrations and seeding.
3. Apply the schema from `apps/api` (it prompts for host, port, database, user and password; `DATABASE_URL` in the environment still works for automation):

```powershell
cd apps/api
npm run migrate:prod -- --confirm
# optional demo data
$env:DATABASE_URL = "<direct connection>"
npm run db:seed
Remove-Item Env:DATABASE_URL
```

4. Never commit these URLs. Keep them in the host dashboards only.
5. The free plan has no automatic backups: take one before every migration (see [BACKUP-RESTORE.md](BACKUP-RESTORE.md)).
6. **Branch and warehouse management** adds the `branch.manage` and `warehouse.manage` permissions with the data migration `20261214100000_branch_warehouse_permissions` (idempotent; grants both to Super Admin, Company Owner and Company Admin). Apply it manually **before deploying the API**, after taking a backup:
   `npm run migrate:prod -- --confirm` (from `apps/api`, see [BACKUP-RESTORE.md](BACKUP-RESTORE.md)).

## 2. Render (API)

1. New -> Web Service -> connect the GitHub repo (`touka-chan/northstar`).
2. Settings:
   - Root directory: `apps/api`
   - Runtime: Docker (uses `apps/api/Dockerfile`)
   - Health check path: `/api/health`
3. Environment variables:
   - `DATABASE_URL` = Supabase pooled URL (port 6543)
   - `JWT_SECRET` = a long random string
   - `JWT_EXPIRES_IN` = `8h`
   - `CORS_ORIGIN` = `https://<your-pages-domain>` (comma-separated if you have preview domains)
   - `PORT` = `3001` (Render injects its own port; the API reads `PORT`)
   - `LOGIN_THROTTLE_LIMIT` = `5`
4. Deploy. Free instances sleep when idle; the first request after sleep is slow.
5. Verify: `https://<render-app>.onrender.com/api/health` returns `{"status":"ok","database":"up"}`.

### Web API proxy

The web app has a same-origin proxy at `/api/[...path]` (`apps/web/src/app/api/[...path]/route.ts`) that forwards requests to the API and streams the response back. **The UI uses it in cookie-login mode** (`NEXT_PUBLIC_COOKIE_AUTH=1`, see below); without that flag the browser still calls the API directly with a bearer token. It reads the server-side `API_UPSTREAM_URL` if set, otherwise `NEXT_PUBLIC_API_URL`. It forwards only an allowlist of headers, drops cookies and client-supplied forwarding headers, and sends `X-Forwarded-For` from Cloudflare's `CF-Connecting-IP`. Known caveat: when API traffic comes through the Worker, the API sees the Worker's egress as the connection, so `TRUST_PROXY_HOPS` and the per-IP throttle must be re-evaluated before the UI is switched to the proxy (no value is changed now).

### Cookie login mode

`NEXT_PUBLIC_COOKIE_AUTH=1` (build time, like `NEXT_PUBLIC_API_URL`) moves the web session from `localStorage` into an httpOnly cookie set by the same-origin proxy. It is **off by default**; without it the web behaves exactly as before.

To enable: build and deploy the web with `NEXT_PUBLIC_COOKIE_AUTH=1` set in the shell (`$env:NEXT_PUBLIC_COOKIE_AUTH = "1"; npm run deploy`), with `PROXY_SHARED_SECRET` already set on both Render and the Worker. Users must sign in once again after the flag is turned on (the legacy token is discarded).

Cookie: `__Host-northstar_session` over https (`northstar_session` on http dev), `HttpOnly; SameSite=Lax; Path=/; Secure` (https only), no `Domain`, `Max-Age` from the JWT `exp` (8 hours fallback). Unsafe requests (POST/PUT/PATCH/DELETE) must carry an `Origin` equal to the Worker's own origin or they get 403.

Rollback: redeploy the web without the flag and users sign in again; tokens expire in at most 8 hours anyway.

Known limits: no CSP yet, and the per-IP throttle depends on the trusted-proxy headers working.

### Trusted client IP from the web proxy

When API traffic goes through the web Worker proxy, the API can take the real client IP from the proxy instead of the connection. The Worker sends `x-proxy-auth` (the shared secret) and `x-client-ip` (the client IP, from Cloudflare's `CF-Connecting-IP`), and the API believes the IP only when the secret matches (constant-time comparison) and the value is a single valid IP. It applies to the throttler and to `Session.ip`.

The secret must be set in **two places**: the Render environment variable `PROXY_SHARED_SECRET` and a Cloudflare Worker secret (set with `wrangler secret put PROXY_SHARED_SECRET`, never committed). It must be at least 32 random characters; rotating it means updating both. With it unset nothing changes: the headers are ignored and `req.ip` (plus `TRUST_PROXY_HOPS`) is used as before.

### Client IP behind a proxy

The API reads the client IP from Express' `req.ip`, which feeds the throttler, the login lockout and `Session.ip`. Behind a proxy this is the proxy's address unless the number of trusted hops is configured with `TRUST_PROXY_HOPS` (a non-negative integer). On Render, with the browser talking straight to the API, set `TRUST_PROXY_HOPS=1`. If another proxy is placed in front of the API (for example a Cloudflare Worker), re-evaluate it: there are more hops, and a forged `X-Forwarded-For` header is a real risk, so only increase it to the exact number of proxies you control. Leaving it unset (or `0`) keeps the previous behaviour - all clients share one throttle bucket and `Session.ip` records the proxy. Only the configured hops from the right of `X-Forwarded-For` are trusted; the API never uses `trust proxy = true`.

### Login lockout

On top of the per-IP `LOGIN_THROTTLE_LIMIT`, an account locks for **15 minutes after 5 consecutive failed password attempts**. A successful login, password reset, or credential rotation clears the counter and the lock; the lock also auto-expires, so no admin unlock endpoint is needed. The `20261213120000_login_lockout` Prisma migration must be applied manually **before deploying the API**; back up the `User` table first.

## 3. Cloudflare (web)

The Next.js app uses the App Router with a dynamic catch-all and middleware, so it needs a
Workers-based adapter. Preferred (Next 15): `@opennextjs/cloudflare`.

```bash
cd apps/web
npm install --save-dev @opennextjs/cloudflare wrangler
# add open-next config + wrangler.jsonc (Workers/Pages, nodejs_compat)
```

`apps/web/wrangler.jsonc` (minimum):

```jsonc
{
  "name": "northstar-web",
  "main": ".open-next/worker.js",
  "compatibility_date": "2026-01-01",
  "compatibility_flags": ["nodejs_compat"],
  "assets": { "directory": ".open-next/assets" }
}
```

Environment:

```
NEXT_PUBLIC_API_URL = https://<render-app>.onrender.com/api   (build-time!)
```

Build and deploy (requires your Cloudflare login or `CLOUDFLARE_API_TOKEN`):

```bash
npx opennextjs-cloudflare build
npx wrangler deploy
```

If the adapter build fails on a route (Edge runtime / Node API), fix that route or fall back to
Vercel for the web - the API and DB setup above is unchanged.

## 4. Cross-service checklist

- [ ] Supabase migrations applied with the direct URL
- [ ] Render API health endpoint green
- [ ] `CORS_ORIGIN` on Render equals the Cloudflare domain
- [ ] `NEXT_PUBLIC_API_URL` points at Render and was set **before** the web build
- [ ] Login works end to end from the deployed web console
- [ ] No secrets committed (`.env`, `.env.local` stay local)

## Known limits of the free tiers

- Render free services sleep after inactivity (cold start ~50s).
- Supabase free plan has storage and connection limits; use the pooler for the API.
- Cloudflare Workers have runtime limits; verify the adapter output locally with
  `npx wrangler dev` before deploying.

## Deployment record

- 2026-12-09: **Web deployed** to Cloudflare Workers as `northstar-web` -> https://northstar-web.lancebradly00.workers.dev
  - Adapter: `@opennextjs/cloudflare` + `wrangler`; files: `apps/web/open-next.config.ts`, `apps/web/wrangler.jsonc`; scripts: `preview`, `deploy`.
  - ~~`NEXT_PUBLIC_API_URL` is NOT yet pointed at a deployed API - rebuild required once Render is live.~~
    Superseded: the API is deployed on Render and the web was rebuilt with `NEXT_PUBLIC_API_URL` pointing at it.
  - ~~API and database: not deployed yet.~~ Superseded: the API runs on Render with Supabase PostgreSQL.

- 2026-12-09: Worker renamed `northstar-web` -> `northstar` (`apps/web/wrangler.jsonc`). New URL: https://northstar.lancebradly00.workers.dev . The old `northstar-web` worker still exists on the account. Exact `northstar.workers.dev` is not possible: workers.dev URLs are `<worker>.<account-subdomain>.workers.dev`.

## Password reset

There is no email provider yet, so in production `forgot-password` cannot deliver the reset link (the token is never logged in production). Admins reset passwords with `scripts/rotate-passwords.ts` until an email provider is added. In development and tests the reset token is logged locally so the flow can be exercised.

## Rotating credentials

The seed password (`Northstar123!`) is for **LOCAL development only** - never use it in production.

To rotate every user password and revoke all sessions against Supabase:

```powershell
cd C:\dev\northstar-erp\apps\api
$env:NODE_ENV = "production"
npx ts-node scripts/rotate-passwords.ts --confirm --confirm-database-name <database name>
Remove-Item Env:NODE_ENV
```
It prompts for the database credentials (session pooler, port 5432) when `DATABASE_URL` is not set; setting it in the environment still works for automation. It prints the target host and database name and requires the database name to be confirmed (the flag above, or an interactive prompt).

The new plaintext passwords are written to the git-ignored `.secrets/rotated-passwords.csv` (email,password). Distribute them securely and delete the file afterwards.

## Deploying the web to Cloudflare

From `apps/web`:

```powershell
# NEXT_PUBLIC_API_URL is baked in at build time: set it in the shell first
$env:NEXT_PUBLIC_API_URL = "<API base URL, including /api>"
npm run preview   # opennextjs-cloudflare build && opennextjs-cloudflare preview
npm run deploy    # opennextjs-cloudflare build && opennextjs-cloudflare deploy
Remove-Item Env:NEXT_PUBLIC_API_URL  # remove after deploying
```

Environment variable names: `NEXT_PUBLIC_API_URL` (build time); Cloudflare auth via `wrangler login` or `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` (deploy time, never committed).

After changing NEXT_PUBLIC_API_URL, rebuild and redeploy the web.
