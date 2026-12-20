# Roadmap and Status

Status against the SRS, `backlog.md` and `docs/SRS-addendum.md`, verified
against the code on `master`. This is a **portfolio project**, not for real
business use. Detail on each area lives in `docs/PROJECT-OVERVIEW.md`.

## Where we stand

| Area | Status | Notes |
|---|---|---|
| Platform foundation | Done | NestJS + Prisma + PostgreSQL, migrations, CI, backups/restore, embedded-PG e2e, Playwright UI tests |
| Auth & RBAC | Done | JWT + revocable sessions, Argon2id, permissions guard, lockout, throttling, password reset endpoints, cookie mode |
| Organization | Done | Company, branches, warehouses; create/edit/deactivate with guards; branch grants for company-wide users |
| Master data | Done (basic) | Products, categories, units, suppliers, customers, employees - create/list/edit, no delete; no departments/positions entity |
| Inventory | Done (core) | Balances, ledger, adjustments, DB non-negative constraints, inactive-record checks |
| Purchasing | Done (core) | PO lifecycle + goods receipts, self-approval block, over-receipt tolerance setting |
| Sales | Done (core) | SO lifecycle, reservations on confirm, dispatch with idempotency, invoice creation |
| Finance | Partial | Invoices read + per-invoice payments; no expenses API, no AR/AP aging, no period close |
| Transfers & counts | Done (core) | Dispatch/receive with in-transit, count approve/post with variance posting |
| Quotations | Done (basic) | Create/status only; no conversion to sales order |
| Reports | Partial | Sales, inventory, purchasing, products |
| Approvals | Partial | PO submit/approve/reject + inbox; no configurable approval rules |
| Notifications / email | Missing | No delivery; bell is demo UI |
| Tax / costing / valuation | Missing | No tax codes, no unit cost on movements, no valuation |

Open SRS/backlog items by dependency (see `backlog.md` for IDs): costing and
valuation (BL-021), reservation entity (BL-022), payment allocation (BL-039),
sales returns/credit notes (BL-034), supplier invoices (BL-030), approval
rules (BL-011), attachments (BL-013), MFA (BL-014), and the rest of the
`backlog.md` table.

## What is next, in priority order

1. **Read-only demo account** so visitors can log in safely.
   A seeded account whose role only grants read permissions, so anyone can
   explore the deployed demo without changing data or approving documents.
2. **Realistic demo data and screenshots.**
   A richer, coherent seed across all branches (orders, receipts, transfers,
   counts, payments) and refreshed screenshots in `docs/screenshots/`.
3. **Invoice lines with VAT 12%** (configurable tax codes), **weighted-average
   unit cost** and **payment allocation** (credit notes optional).
   This unlocks valuation, tax-aware invoices and multi-invoice payments -
   the biggest functional gaps in Finance/Inventory today.

## Explicitly out of scope for now

Email provider, monitoring/alerts, load testing, period close, aging reports,
automated migrations in deploy, and a full accounting ledger. These are known
gaps, deliberately deferred for a portfolio project.

## Known limitations / borderline items

- The Organization screens are readable by any signed-in user: the API has no
  `branch.read` permission (manage actions are gated by `branch.manage` /
  `warehouse.manage`).
- The branch switcher lists inactive branches too (they are assignments, not
  active branches); `isCompanyWide` compares assignment count with the active
  branch count.
- The Playwright UI suite is not in CI (it needs a browser download and builds;
  see `apps/web/scripts/test-ui.mjs`).
- `forgot-password` cannot deliver reset links in production (no email
  provider); admins reset passwords with the scripts.
- Migrations are applied manually by the owner before deploying the API; the
  deploy pipeline does not run them.
- Expenses, the dashboard and the notifications bell are demo UI without an
  API.
- Quotations have no stock effect and do not convert to sales orders.
- Warehouse codes are globally unique while branch codes are unique per
  company.
