# Local Development Setup

From zero to a running Northstar ERP on your own machine. Verified on Windows 11
with Node.js 24 (the version CI uses) and npm 11; the commands are the same on
Linux/macOS unless noted.

## Prerequisites

| Requirement | Notes |
|---|---|
| Node.js 24 | The version `.github/workflows/ci.yml` uses. |
| npm | Ships with Node. On Windows use `npm.cmd` if PowerShell blocks `npm.ps1` (see Common problems). |
| Git | Any recent version. |
| Microsoft Visual C++ Redistributable (x64) | **Windows only, only if needed.** PostgreSQL binaries are built with the MSVC runtime. If `initdb` exits with code `0xC0000135` (DLL not found) *after* the install scripts were approved (step 1), installing this redistributable is the fix. On this setup the same error came from unapproved install scripts, not a missing runtime. |
| PostgreSQL 16+ | Optional: the repo can run an embedded PostgreSQL instead (no Docker, no admin rights). |

## 1. Install dependencies

```powershell
cd apps/api ; npm ci
cd ../web  ; npm ci
```

If npm reports packages with install scripts that are "not yet covered by
allowScripts", approve them once per machine:

```powershell
cd apps/api ; npm install-scripts approve @embedded-postgres/windows-x64 @prisma/engines prisma
cd ../web  ; npm install-scripts approve esbuild workerd
```

## 2. Environment files

```powershell
cd apps/api
Copy-Item .env.example .env
```

Edit `apps/api/.env`:

- `DATABASE_URL` - keep the default from `.env.example` (it matches the
  embedded database started in step 3), or point it at your own PostgreSQL.
- `JWT_SECRET` - any long random string for local use. Never reuse a real one.
- Everything else can stay commented out or empty for local development.

The web app needs no `.env` locally: it defaults to `http://localhost:3001/api`.
Copy `apps/web/.env.example` to `.env.local` only if you want a different API URL.

## 3. Database: migrate and seed

```powershell
cd apps/api
npm run db:dev          # terminal 1: embedded PostgreSQL on :5432 (data in .data/pg)
```

Keep that terminal running. In another terminal:

```powershell
cd apps/api
npm run prisma:generate
npm run prisma:migrate   # applies prisma/migrations
npm run db:seed          # demo company, users, products, documents
```

`db:seed` resets the demo data. It is for local/test databases only - never run
it against a real database.

## 4. Run the apps

```powershell
cd apps/api
npm run dev              # builds and starts the API on http://localhost:3001/api
```

```powershell
cd apps/web
npm run dev              # http://localhost:3000
```

Sign in with one of the seeded demo accounts (see `apps/api/prisma/seed.ts`).

## Demo account (read-only)

The `Demo Viewer` role is made for the public demo: it can only read business
data. It cannot create, edit, approve, post, dispatch, receive, adjust or manage
anything, cannot read users, roles, the audit log or settings, and cannot change
its own password (the reset flow refuses it).

- The role comes from the seed locally and from the
  `20261221100000_demo_viewer_role` migration in production.

### Provisioning the demo account

`apps/api/scripts/create-demo-user.ts` creates or updates the account. It is
idempotent: an existing account gets a new password, is set Active and
unlocked, keeps exactly the `Demo Viewer` role, and is granted every active
branch (company-wide). It never touches other users, and it writes an audit
event (`user.demo_provisioned`) in the same transaction.

```powershell
cd apps/api
npm run demo:user -- --confirm
```

With `DATABASE_URL` set it uses that database; otherwise it prompts for host,
port, database, user and password (hidden). It then prints the target host and
database and asks you to **type the database name**, then for:

1. the demo account email (visible, e.g. `demo@example.com`),
2. the demo password (hidden, 12+ characters),
3. the same password again.

The password is only ever read from the hidden prompt - never from an argument
or a file. Re-run the same command any time to rotate the password or unlock
the account.

It only ever modifies the demo account: an email that already belongs to an
account with any role other than `Demo Viewer` is refused and nothing is
changed, and an existing Employee record is renamed only when it is the demo
one (`DEMO-VIEWER`). Sign in with it afterwards: only permitted modules appear in the
navigation and write actions are hidden on every screen.

## Demo data

`apps/api/scripts/demo-data.ts` fills an existing demo database with realistic
activity (more products, suppliers, customers, purchase orders, receipts,
sales orders, dispatches, invoices, payments, transfers and stock counts)
**through the application's own services**, so every business rule holds. It
only ever adds - it never deletes, truncates or updates an existing row, never
touches users, roles, passwords or settings (other than its own `demo.data`
marker), and refuses to run twice unless `--allow-rerun` is passed (master
records use deterministic `DEMO-` codes, documents are tagged "Demo data").

```powershell
cd apps/api
npm run demo:data -- --confirm                        # dry run: prints what would be created, writes nothing
# take a backup first (see docs/BACKUP-RESTORE.md), then:
npm run demo:data -- --confirm --apply                # creates the data
npm run demo:data -- --confirm --apply --allow-rerun  # resume / apply again
npm run demo:data -- --confirm --apply --top-up       # second pass: more stock + sales activity
```

**Top-up (`--top-up`).** After the first apply the sales side can look thin,
because sales orders whose warehouse has no stock stay Draft. The top-up runs
on an already-applied demo (no `--allow-rerun` needed): it posts more receipts
in every warehouse, progresses the existing demo sales orders (confirm,
partial/full dispatch, invoices, payments) and adds quotations and stock
counts. It is additive and idempotent like the rest - a second top-up adds
nothing - and never leaves more than 20% of the demo sales orders in Draft.
Recommended order: backup, dry run (`--confirm --top-up`), then apply
(`--confirm --apply --top-up`). Expect roughly 5-15 minutes against a remote
database.

Prompts, in order: database credentials (only when `DATABASE_URL` is unset),
**type the database name**, and - for `--apply` only - **type `backup-taken`**
after taking a backup. The dry-run output lists counts by type and any
problems it saw (for example missing actors for the required permissions).
Dispatches, receipts, invoices and movements carry today's date (that is how
the real flows stamp them); expected and paid dates are backdated across the
last 90 days.

**Duration over a remote connection.** Every round trip to a hosted database
(hundreds of milliseconds) adds up: expect roughly 15-40 minutes for the full
run against a remote database, versus a few minutes locally. Progress lines
(`[12.3s] Purchase orders 10/32 · ~40s left`) show it is still working. The
script's client uses high interactive-transaction limits (`TX_OPTIONS` in the
script: 60 s maxWait, 300 s timeout) so latency does not trip Prisma's 5 s
default; the production API's own timeouts are not changed.

**Resuming after a failure.** Every step is safe to retry: masters use fixed
`DEMO-` codes, documents are found by their "Demo data #N" note or
idempotency key, and each flow continues from the status it is already in. If
a run stops (timeout, network drop, Ctrl+C), run the same command again with
`--allow-rerun`; it only adds what is missing, never duplicates, and never
touches non-demo rows:

```powershell
npm run demo:data -- --confirm --apply --allow-rerun
```

The failure message prints the exact command to resume. A run that never
started writing can simply be retried without the flag.

**Undo.** There is no delete mode by design: restore the backup you took
before applying (`apps/api/scripts/restore-db.ts`, see
[docs/BACKUP-RESTORE.md](BACKUP-RESTORE.md)).

```powershell
cd apps/api
npm run test:e2e         # Jest e2e: starts its own embedded PostgreSQL (:5434) and API (:3101)
```

```powershell
cd apps/web
npm run test:proxy       # same-origin proxy unit tests
npm run test:org         # organization form validation tests
npx playwright install chromium   # once
npm run test:ui          # Playwright UI tests (boots the local stack on free ports)
npm run test:ui:cookie   # same, in cookie-session mode
```

Lint, typecheck and build in both apps: `npm run lint`, `npm run typecheck`,
`npm run build`.

## Common problems

- **`npm` fails with "running scripts is disabled on this system"** (PowerShell
  execution policy): use `npm.cmd` instead of `npm`, or run
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
- **`npm ci` fails with EPERM / file in use**: a dev server is holding
  `node_modules`. Stop the process listening on the web dev port (3010 in this
  setup's convention, 3000 by default) and retry.
- **Embedded PostgreSQL fails to initialize (`0xC0000135`, DLL not found)**:
  first make sure the install scripts were approved (step 1) - the package
  hydrates its required binaries on postinstall, and skipping that produces the
  same error. If it still fails, install the Microsoft Visual C++
  Redistributable (x64) and retry.
- **`prisma generate` fails without a database**: it only needs the variable to
  exist, e.g. `$env:DATABASE_URL = "postgresql://ci:ci@localhost:5432/ci"`.
- **PostgreSQL will not start after a crash**: delete the stale
  `apps/api/.data/pg/postmaster.pid` (only when no postgres process is running).
- **Port already in use**: 5432 (database), 3001 (API), 3000 (web), 5434/3101
  (e2e stack). Stop the other process or change the port in the env.
- **The web app shows demo data instead of the API**: the API was unreachable -
  check it is running and that `NEXT_PUBLIC_API_URL` matches its address, then
  sign in again.
