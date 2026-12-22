# Northstar ERP

Multi-branch inventory, purchasing and sales for distribution companies in the
Philippines: products, suppliers and customers, purchase orders and goods
receipts, quotations, sales orders, invoices and payments, transfers and stock
counts, with branch-level scoping and an audit log. Amounts are in PHP and dates
in Asia/Manila.

> **Status:** a working demo build running on sample company data for the
> fictional Northstar Trading Corporation. Not built yet: tax/VAT, unit costing
> and valuation, an accounting ledger and period close, email delivery and
> configurable approval rules; expenses and the dashboard are sample UI without
> an API.

## Who built this

Northstar ERP is built by [touka-chan](https://github.com/touka-chan).

## Live demo

- Web app: https://northstar.lancebradly00.workers.dev
- Demo login (read-only, sample data): `demo@northstar.ph` / `1roD7FpteMsbxuCKR0`
- The API runs on a free host that sleeps when idle, so the first request can take
  up to a minute. If sign-in shows an error, wait a moment and try again.
- The demo account is read-only: it can browse inventory, purchasing, sales and
  finance data but cannot change anything, and cannot see administration screens.

## What exists today

Screens are verified against the code in `apps/web` (`src/lib/modules.ts`,
`src/components/layout/nav-data.ts`, `src/app/[...slug]/page.tsx`) and the API
controllers in `apps/api/src`.

| Area | Screens / API |
|---|---|
| Overview | Dashboard (sample UI with sample figures, no API) |
| Inventory | Stock balances, adjustments, stock counts, inter-warehouse transfers |
| Procurement | Purchase orders, goods receipts |
| Sales | Quotations, sales orders, invoices |
| Finance | Invoices and payments (API); expenses are sample UI without an API |
| Master data | Products, categories, units of measure, suppliers, customers, employees |
| Organization | Branches and warehouses (create/edit/deactivate, scoped to your branches) |
| Administration | Users & roles, settings, audit log |

Document numbering is per company/type/year with a single atomic upsert
(`INSERT … ON CONFLICT DO UPDATE SET lastValue = lastValue + 1 RETURNING`); the
counter row's lock serializes concurrent callers (no advisory locks), so
concurrent creates never reuse a number.

## Screens

Captured from the local stack (sample company data):

| Branches | Warehouses |
|---|---|
| ![Branches](docs/screenshots/branches.png) | ![Warehouses](docs/screenshots/warehouses.png) |

Audit log: ![Audit log](docs/screenshots/audit-log.png)

## Architecture

```
Browser
  └─ Web console     Next.js 15 (App Router)  → Cloudflare Workers via OpenNext
       └─ API        NestJS (REST, /api)      → Render
            └─ DB    Prisma 7 + PostgreSQL    → Supabase (managed Postgres)
```

- **Web** (`apps/web`): Next.js 15 + React 19 + Tailwind CSS 4, deployed as a
  Cloudflare Worker with `@opennextjs/cloudflare` and `wrangler`.
- **API** (`apps/api`): NestJS 12 with Prisma 7 over PostgreSQL. The same-origin
  `/api/[...path]` route in the web app can proxy API calls (used by cookie mode).
- **Database**: PostgreSQL; the schema lives in `apps/api/prisma/schema.prisma`
  with versioned migrations in `apps/api/prisma/migrations`.

## Security and operations

Implemented in the code (see `apps/api/src`):

- **Auth**: JWT bearer tokens backed by revocable server-side sessions
  (`Session` rows are checked on every request, so logout/expiry is immediate).
- **Passwords**: Argon2id hashing (`hash-wasm`), OWASP-minimum parameters.
- **Authorization**: role → permission checks via a permissions guard
  (`@RequirePermissions`); branch data scope by user-to-branch assignment.
- **Login lockout**: an account locks for 15 minutes after 5 consecutive failed
  logins, plus per-IP login throttling.
- **Audit log**: written inside the same transaction as each change, so an audit
  failure rolls the change back; readable per branch with scoping.
- **Cookie-session mode**: optional `NEXT_PUBLIC_COOKIE_AUTH=1` build moves the
  session into an httpOnly cookie set by the same-origin proxy (no token in
  localStorage).
- **Backup/restore tooling**: `apps/api/scripts/backup-db.ts` and
  `restore-db.ts` with checksum verification and optional AES-256-GCM encryption
  (see [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md)).
- **Organization management**: branch and warehouse CRUD with deactivation
  guards (no deleting a branch with active warehouses, no deactivating a
  warehouse with stock or open documents) and automatic branch grants for
  company-wide users.

## Running locally

Prerequisites: Node.js 24 (the version CI uses), PostgreSQL (or the embedded one below).

### API (`apps/api`)

```bash
cd apps/api
npm install
cp .env.example .env          # set DATABASE_URL and JWT_SECRET
npm run db:dev               # optional: embedded PostgreSQL on :5432 (keep running)
npm run prisma:generate
npm run prisma:migrate      # apply migrations
npm run db:seed             # sample data
npm run dev                 # http://localhost:3001/api
```

### Web (`apps/web`)

```bash
cd apps/web
npm install
npm run dev                 # http://localhost:3000 (talks to the API above)
```

`NEXT_PUBLIC_API_URL` (build time) points the web app at the API; leave it unset for
`http://localhost:3001/api`. Sign in with one of the seeded accounts.

## Tests and CI

- **API e2e** (`apps/api`, Jest + embedded PostgreSQL, `npm run test:e2e`):
  boots its own PostgreSQL and API, so no Docker is needed.
- **Web unit checks** (`apps/web`): `npm run test:proxy` (same-origin proxy
  helpers) and `npm run test:org` (organization form validation).
- **Web UI tests** (`apps/web`, Playwright): `npm run test:ui` boots the embedded
  API and the built web app on free local ports and drives the organization
  screens in Chromium; `npm run test:ui:cookie` repeats the login/create flow in
  cookie-session mode. Run `npx playwright install chromium` once first.
- **CI** (`.github/workflows/ci.yml`): web lint/typecheck/build and API
  lint/typecheck/build/e2e on every push and pull request. The Playwright suite
  is not in CI yet (it is heavy and needs a browser download).

## Documentation

- [docs/PROJECT-OVERVIEW.md](docs/PROJECT-OVERVIEW.md) - architecture, domain model, modules, security, verified claims
- [docs/ROADMAP.md](docs/ROADMAP.md) - status against the SRS/backlog and what is next
- [docs/DEV-SETUP.md](docs/DEV-SETUP.md) - local setup from zero, tests and common problems
- [AGENTS.md](AGENTS.md) - working agreement for coding agents (and [CLAUDE.md](CLAUDE.md))
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) - Cloudflare (web), Render (API), Supabase (DB)
- [docs/BACKUP-RESTORE.md](docs/BACKUP-RESTORE.md) - backup, verify and restore
- [docs/SRS-addendum.md](docs/SRS-addendum.md) - requirements addendum
- [design/design-system.md](design/design-system.md) - UI design system

## License

No license has been added yet.
