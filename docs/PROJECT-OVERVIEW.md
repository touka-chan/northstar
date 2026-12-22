# Project Overview

Durable project memory for Northstar ERP. Everything here is verified against
the code on `master`; when something could not be verified it says so.

## 1. Purpose and scope

Northstar ERP is a multi-branch inventory, purchasing and sales system for
distribution companies in the Philippines, built against a comprehensive SRS
(`Northstar_ERP_Comprehensive_SRS.docx`). This is a working demo build running
on sample company data for the fictional Northstar Trading Corporation: the
workflows run end to end, but it is not production-ready. Not built yet:
tax/VAT, unit costing and valuation, an accounting ledger and period close,
email delivery and configurable approval rules; expenses and the dashboard are
sample UI without an API.

- Currency PHP, timestamps stored UTC and displayed in Asia/Manila.
- Modular monolith: one Next.js web app, one NestJS API, one PostgreSQL database.
- Scope follows SRS §6 (functional requirements) with gaps tracked in
  `backlog.md` and `docs/SRS-addendum.md`; see `docs/ROADMAP.md` for status.

## 2. Architecture and deployment topology

```
Browser
  └─ Web console      Next.js 15 (App Router) + React 19 + Tailwind 4
       │                deployed to Cloudflare Workers via @opennextjs/cloudflare
       ├─ /api/[...path] same-origin proxy (optional, used in cookie mode)
       └─ API         NestJS 12 REST under /api          → Render
            └─ DB     Prisma 7 + PostgreSQL (Supabase)   → Supabase
```

Verified in the repo: `apps/web/wrangler.jsonc` (Worker `northstar`, assets
binding, `nodejs_compat`), `apps/web/open-next.config.ts`, `apps/api/Dockerfile`
(node:24-slim, `dist/main.js`), `apps/api/prisma/schema.prisma`, CI in
`.github/workflows/ci.yml`. The production hostnames and services are described
in `docs/DEPLOYMENT.md`.

**Same-origin proxy and cookie mode.** `apps/web/src/app/api/[...path]/route.ts`
forwards requests to a fixed upstream (`API_UPSTREAM_URL`, else
`NEXT_PUBLIC_API_URL`), allowlisting headers and dropping cookies. With the
build flag `NEXT_PUBLIC_COOKIE_AUTH=1` the web session lives in an httpOnly
cookie (`__Host-northstar_session` over https, `northstar_session` on http
dev), set by the proxy when the login response contains a token; the token is
removed from the JSON body. Unsafe methods require an `Origin` equal to the
Worker's origin. Without the flag the browser talks to the API directly with a
bearer token in `localStorage`.

**Trusted proxy IP handoff** (no secret values here): the Worker sends
`x-proxy-auth` (the shared secret from server-side env) and `x-client-ip`
(from Cloudflare's `CF-Connecting-IP`). The API believes the IP only when the
secret matches (SHA-256 values compared in constant time) and the value is a
single valid IP; otherwise it uses `req.ip` and `TRUST_PROXY_HOPS`
(`apps/api/src/common/client-ip.ts`).

## 3. Domain model summary

From `apps/api/prisma/schema.prisma`:

- **Tenant and org:** `Company` 1→n `Branch` 1→n `Warehouse`. `Branch` code is
  unique per company; `Warehouse` code is globally unique.
- **People and access:** `User` (company), `Role`, `Permission`,
  `RolePermission`, `UserRole`, `UserBranchAccess` (user→branch, optional
  warehouse), `Employee` (branch, optional user), `Session`,
  `PasswordResetToken`.
- **Master data:** `Category` (self-referencing tree), `UnitOfMeasure`,
  `Product` (SKU unique per company), `Supplier`, `Customer`.
- **Inventory:** `InventoryBalance` (unique per product+warehouse; onHand,
  reserved, inTransit), `StockMovement` (append-only ledger with source
  type/id and optional idempotency key).
- **Purchasing:** `PurchaseOrder` → `PurchaseOrderItem`; `GoodsReceipt` →
  `GoodsReceiptItem` (received/accepted/rejected/damaged).
- **Sales:** `SalesOrder` → `SalesOrderItem`; `SalesDispatch`; `Invoice`;
  `Payment`; `Quotation` → `QuotationItem`.
- **Stock operations:** `Transfer` → `TransferItem`; `StockCount` →
  `StockCountItem`.
- **Platform:** `AuditLog`, `DocumentSequence` (unique per company/type/year),
  `CompanySetting`.

## 4. Module list with status

API routes from `apps/api/src/*/*.controller.ts`; web screens from
`apps/web/src/components` and `nav-data.ts`. "Implemented" means the flow exists
end to end in the API; the web may be thinner.

| Module | API | Web | Status |
|---|---|---|---|
| Auth | `POST /auth/login`, `logout`, `GET /auth/me`, `POST /auth/forgot-password`, `reset-password` | login, forgot-password | Implemented |
| Users & roles | `GET /users`, `GET /roles`, `PATCH /users/:id/roles` | Users & Roles | Implemented (basic) |
| Organization | `GET /company`, `GET/POST/PATCH /branches`, `GET/POST/PATCH /warehouses` | Branches, Warehouses | Implemented |
| Catalog | products (`GET/POST/PATCH`), `GET/POST /categories`, `GET/POST /units` | Products, Categories, Units | Implemented (no delete) |
| Parties | `GET/POST/PATCH /suppliers`, `/customers` | Suppliers, Customers | Implemented (no delete) |
| HR | `GET/POST/PATCH /employees` | Employees | Implemented (no departments/positions entities) |
| Inventory | `GET /inventory/balances`, `GET /inventory/movements`, `POST /inventory/adjustments` | Inventory, Stock detail, Adjustment form | Implemented (no costing/valuation) |
| Purchasing | `GET/POST /purchase-orders`, `submit`, `approve`, `reject`, `POST /purchase-orders/:id/receipts`, `GET /goods-receipts` | Purchase Orders, Goods Receipts, Approvals | Implemented |
| Sales | `GET/POST /sales-orders`, `confirm`, `cancel`, `dispatch` (creates `SalesDispatch` + `Invoice`) | Sales Orders | Implemented |
| Finance | `GET /invoices`, `GET /invoices/:id`, `POST /invoices/:id/payments`, `GET /payments` | Invoices, Payments | Partial (one invoice per payment; no expenses API) |
| Stock | transfers (`GET/POST`, `approve`, `dispatch`, `receive`), stock counts (`GET/POST`, `PATCH`, `approve`, `post`) | Transfers, Stock Counts | Implemented |
| Quotations | `GET/POST /quotations`, `PATCH /quotations/:id/status` | Quotations | Implemented (basic) |
| Reports | `GET /reports/sales`, `/inventory`, `/purchasing`, `/products` | Reports | Partial (4 reports) |
| Settings | `GET/PATCH /settings` | Settings | Implemented (basic) |
| Audit | `GET /audit-logs` | Audit Log | Implemented |
| Health | `GET /health` | - | Implemented |
| Expenses | none | Expenses (demo data) | Web demo only |
| Notifications | none | bell (demo) | Not implemented |

## 5. Security model

- **Authentication:** JWT bearer token (`JWT_SECRET`, `JWT_EXPIRES_IN`,
  default 8h) plus a server-side `Session` row checked on every request
  (`apps/api/src/common/guards/jwt-auth.guard.ts`); revoking the session
  invalidates the token immediately. Logout revokes it.
- **Password storage:** Argon2id (`hash-wasm`), OWASP parameters - 19 MiB,
  2 iterations, 1 lane (`apps/api/src/auth/password.ts`).
- **Authorization:** global `PermissionsGuard` reading `@RequirePermissions`
  metadata, permissions from the user's roles (`permissions.guard.ts`).
- **Login protection:** per-account lockout after 5 consecutive failures for 15
  minutes (`login-lockout.ts`, enforced in `auth.service.ts`), plus per-IP
  throttling of login (`@Throttle`, default 5/min, `LOGIN_THROTTLE_LIMIT`).
- **Input validation:** global `ValidationPipe` with `whitelist` and
  `forbidNonWhitelisted`.
- **Client IP:** `ClientIpThrottlerGuard` + trusted proxy headers (above).
- **Web session (cookie mode):** httpOnly, SameSite=Lax, Secure on https.
- Known limits: no MFA, no CSP, and the per-IP throttle depends on the proxy
  configuration being correct.

## 6. Audit model

`AuditLog` (actor, branch, action, entity type/id, outcome, JSON metadata,
createdAt) records authentication events, document writes, role changes and
settings changes. `AuditService.log(entry, tx?)` accepts the caller's
transaction; every money- or stock-changing operation passes its `tx`, so the
audit row commits or rolls back with the change. Action names are a stable
contract (never rename them). Reads are scoped: company-wide users see all,
others see their branches plus their own branch-less events
(`audit.controller.ts`).

## 7. Document numbering

`DocumentSequence` holds `lastValue` per company/docType/year.
`nextDocumentNumber` (`apps/api/src/common/document-sequence.ts`) allocates with
one atomic statement:

```sql
INSERT INTO "DocumentSequence" ... VALUES (..., 1)
ON CONFLICT ("companyId","docType","year")
DO UPDATE SET "lastValue" = "DocumentSequence"."lastValue" + 1
RETURNING "lastValue"
```

The counter row's lock serializes concurrent callers - no advisory locks - and
callers wrap writes in `withNumberRetry` (`common/document-number.ts`) for the
rare unique-collision case. Numbers are `PREFIX-YEAR-0001`.

## 8. Inventory rules

- `InventoryBalance` is the projection; `StockMovement` is the ledger. Every
  posting locks the balance row (`SELECT ... FOR UPDATE`) and writes the
  movement plus the new balance in one transaction.
- Database CHECK constraints forbid negative `onHand`, `reserved` and
  `inTransit` (`20261207160000_balance_checks`). `reserved <= onHand` is a
  service-layer policy: new reservations/dispatches respect availability, and
  adjustments may drop on-hand below reserved but log an
  `inventory.below_reserved` audit event listing the affected orders.
- Inactive products, suppliers, customers, branches and warehouses are
  rejected in new documents (`common/active.ts` + `assertActive` calls).
- Transfer dispatch moves stock to the destination's `inTransit`; receive
  converts it to `onHand` (partial receipts supported).
- Idempotency keys on receipts, dispatches, receives, payments, adjustments and
  stock-count posts make retries safe.

## 9. Branch scoping and permissions

Two layers:

1. **Permissions** (what you may do): role → permission codes.
2. **Branch scope** (which records you see): `UserBranchAccess` assignments.
   `BranchScopeService` decides: a user assigned every active branch is
   company-wide (`isCompanyWide`); otherwise queries are filtered to
   `branchIds` and single records go through `assertBranch`/`assertAnyBranch`.
   List endpoints also accept an optional `branch` code that only narrows the
   caller's scoped result (a foreign branch is a 403); the sidebar selector
   sends it for the inventory, purchase order, sales order and invoice lists.
   See [BRANCH-FILTER.md](BRANCH-FILTER.md).

Creating a branch or editing branches requires company-wide scope
(`org.service.ts`); creating/reactivating a branch also grants it to every
currently company-wide user in the same transaction. The API enforces scope in
each service for branch-owned resources; the UI's checks are a preview only
(SRS §4.1).

## 10. Main business flows

**Procure-to-pay** (`purchasing.service.ts`): PO `Draft` → submit
`Submitted` → approve `Approved` (self-approval blocked) → goods receipt
posts accepted quantities into stock (balance + movement + audit in one
transaction). Supplier invoices/payables are not implemented yet.

**Order-to-cash** (`sales.service.ts`, `finance.service.ts`): quotation
(no stock effect) → SO `Draft` → confirm (reserves stock) → dispatch (locks
balance, deducts on-hand, writes `SalesDispatch` + `Invoice` + audit,
idempotent) → payment recorded against the invoice (invoice row locked, no
overpayment; audit in the same transaction).

**Transfers** (`stock/transfers.service.ts`): `Submitted` → approve →
dispatch (source on-hand down, destination in-transit up) → receive
(in-transit down, on-hand up; partial receipts allowed).

**Stock counts** (`stock/counts.service.ts`): create from warehouse balances →
save counted lines → approve (all lines counted) → post (variance movements per
product, under row locks, audited).

## 11. Phase 1 claim check

Each claim checked directly in the code on `master`.

| # | Claim | Result | Evidence |
|---|---|---|---|
| a | Every money/stock-changing flow writes its audit entry in the same transaction | **TRUE** | `inventory.service.ts` adjustment (tx), `finance.service.ts` payment (tx), `purchasing.service.ts` receipt, `sales.service.ts` dispatch, `stock/transfers.service.ts` dispatch/receive, `stock/counts.service.ts` post all call `audit.log(..., tx)` inside `$transaction`. Caveat: status-only transitions (PO submit/approve/reject, transfer approve, count approve) update the row and then audit **outside** a transaction - they do not change money or stock. |
| b | Negative stock impossible at the database level | **TRUE** | `20261207160000_balance_checks/migration.sql` adds CHECK `onHand >= 0`, `reserved >= 0`, `inTransit >= 0` (`reserved <= onHand` stays a service policy, as documented there). |
| c | Document numbers generated atomically per company/type/year | **TRUE** | `common/document-sequence.ts` single `INSERT ... ON CONFLICT ... RETURNING`; `DocumentSequence @@unique([companyId, docType, year])`. |
| d | Login lockout (5 failures, 15 min) and per-IP throttling exist | **TRUE** | `auth/login-lockout.ts` (maxFailedAttempts 5, lockDurationMs 15 min), enforced in `auth.service.ts`; `@Throttle` on login in `auth.controller.ts` + `ClientIpThrottlerGuard`. |
| e | Production never receives seed data; new permissions need idempotent data migrations | **TRUE** | `apps/api/Dockerfile` runs no seed; `scripts/migrate-prod.ts` only runs `prisma migrate deploy`; seed runs via `npm run db:seed` and in e2e setup only. The `20261214100000_branch_warehouse_permissions` migration is the idempotent pattern. |
| f | Branch scoping enforced on the API for every branch-owned resource | **TRUE** | Every branch-owned service uses `BranchScopeService`: purchasing, sales, finance, stock, counts, quotations, hr, inventory, reports, org, audit (`assertBranch` / `assertAnyBranch` / `isCompanyWide`). Caveat: the org screens are readable by any signed-in user because there is no `branch.read` permission (see `docs/ROADMAP.md` limitations). |
| g | Cookie mode keeps the token out of JS-readable storage | **TRUE** | `api-proxy.ts` sets `HttpOnly`; `session-provider.tsx` clears the legacy `localStorage` token in cookie mode; `document.cookie` cannot read httpOnly cookies. Covered by `api-proxy.node-test.mjs` and the Playwright cookie test. |
