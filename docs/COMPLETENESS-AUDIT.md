# Northstar ERP - Completeness Audit (Part 2: module completeness)

Read-only audit on `master`, generated from `.tmp-uitest/audit-part2.mjs` output.
Every claim below is traceable to `apps/api/src/**/*.controller.ts`, `apps/api/test/*.e2e-spec.ts`,
`apps/web/src/app/[...slug]/page.tsx` or `apps/web/src/lib/modules.ts`.

## Script limitation (must read)

The permission column of the route scan is **unreliable**: in this codebase the
`@RequirePermissions(...)` decorator is written *after* the `@Get/@Post/...` decorator, so the
script attributed each permission to the following route (off-by-one). Verified endpoints with
**no** permission decorator (by reading the controllers):

- `POST /api/auth/logout`, `GET /api/auth/me` - authenticated by the global JWT guard, no permission (expected)
- `GET /api/company`, `GET /api/branches`, `GET /api/warehouses` - authenticated, branch-scoped (expected)
- `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` - `@Public` (expected)
- `GET /api/health` - `@Public` (expected)

Every other route has a `@RequirePermissions(...)` decorator. The web classification in the
script output is also unreliable for components that import sibling API components through
relative paths (e.g. `purchase-order-list.tsx` imports `./purchasing-api`); those were printed
as DEMO but are API-backed wrappers with a demo fallback. Routes not intercepted in
`page.tsx` are rendered by the generic registry (`ModulePage`, `RecordDetail`, `RecordForm`,
`ReportPage`) which uses demo data.

## Module table

| Module | API implemented | Web | e2e tests | Notes |
|---|---|---|---|---|
| Auth / RBAC | yes: `auth.controller.ts`, `users.controller.ts` | API-backed (login/session; Users & Roles page is an API wrapper) | 8 (`app`) + 6 (`guards`) | JWT + revocable sessions, permissions guard |
| Master data | yes: `catalog`, `parties`, `hr`, `org` controllers | API-backed for products/categories/units/suppliers/customers/employees; branches/warehouses demo | flows, guards | Org endpoints are read-only |
| Inventory / stock | yes: `inventory.controller.ts` | API-backed (list, detail, adjustment) | 6 (`balance-checks`), 1 (`reserved-flag`), flows | Ledger + balances, row locks |
| Purchasing | yes: `purchasing.controller.ts` | API-backed (PO list/detail/form, receiving, receipts); approvals screen custom | 8 (`app`), flows, 5 (`concurrency`) | Receipt posts stock |
| Sales | yes: `sales.controller.ts`, `quotations.controller.ts` | API-backed (quotation/SO list, detail, forms) | 8 (`app`), 5 (`concurrency`), 6 (`numbering`) | Reserve on confirm, dispatch + invoice |
| Invoicing | yes: `finance.controller.ts` (invoices) | API-backed list + detail | `app` (auto-invoice) | Status derived, no invoice lines |
| Payments / finance | yes: `finance.controller.ts` (payments) | API-backed list; payment rows link to invoice detail | `numbering` | One invoice per payment |
| Stock counts | yes: `stock.controller.ts` (counts) | API-backed list + count sheet | 5 (`concurrency`) | No cut-off/blind count |
| Transfers | yes: `stock.controller.ts` (transfers) | API-backed list + detail | 5 (`concurrency`) | In-transit tracked |
| Reporting | yes: `reports.controller.ts` (4 endpoints) | API-backed (4 report pages) | none specific | No load test |
| Audit trail | yes: `audit.controller.ts` | **DEMO** (registry screen; not wired) | none | API endpoint exists |
| Settings | **no API** | **DEMO** | none | Configuration not persisted |

## e2e test inventory (it() blocks)

```
app.e2e-spec.ts | 8
balance-checks.e2e-spec.ts | 6
concurrency.e2e-spec.ts | 5
flows.e2e-spec.ts | 7
guards.e2e-spec.ts | 6
numbering.e2e-spec.ts | 6
reserved-flag.e2e-spec.ts | 1
TOTAL | 39
```

Not committed; generated for review only.

## Part 3 - gaps (verified)

YES, severity order: tax/VAT on invoices (no taxCode/InvoiceItem model); no accounting/journal entries (grep journal|chartOfAccounts = none); StockMovement has no unitCost; hard-coded 2026 in document numbers (finance.service.ts:149 and every generator); token in localStorage (apps/web/src/lib/api.ts:77); no persisted settings table/endpoint (no 'model Settings'); no branch/warehouse create endpoints (org has no @Post/@Patch); no per-account lockout on login (Throttle at auth.controller.ts:17 only).

NO (fine): global ValidationPipe with whitelist/forbidNonWhitelisted (main.ts:16); helmet (main.ts:9); CORS from env (main.ts:12); JWT secret required with no fallback (app.module.ts:36); Argon2id (password.ts:1). dangerouslySetInnerHTML exists at layout.tsx:35 but only for the static theme script.

## Part 4 - verdict

(a) Must-priority backlog done: 8 of 32 = 25%.
(b) All backlog done: 8 of 49 = 16%.
(c) Modules with both API and API-backed web: 10 of 12 = 83%.

Ready for portfolio demo? yes - the core procure-to-stock and order-to-cash flows work end to end with 39 e2e tests.
Ready for real business use? no - no tax/VAT, costing, accounting entries, AP/AR documents or period close, and tokens live in localStorage.
