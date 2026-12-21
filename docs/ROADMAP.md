# Roadmap and Status

Status against the SRS, `backlog.md` and `docs/SRS-addendum.md`, verified
against the code on `master`. This is a working demo build with sample company
data, not a production system. Detail on each area lives in
`docs/PROJECT-OVERVIEW.md`.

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
| Notifications / email | Missing | No delivery; bell is sample UI |
| Tax / costing / valuation | Missing | No tax codes, no unit cost on movements, no valuation |

Open SRS/backlog items by dependency (see `backlog.md` for IDs): costing and
valuation (BL-021), reservation entity (BL-022), payment allocation (BL-039),
sales returns/credit notes (BL-034), supplier invoices (BL-030), approval
rules (BL-011), attachments (BL-013), MFA (BL-014), and the rest of the
`backlog.md` table.

## What is next, in priority order

Done: the read-only demo account, the richer demo data and the demo UI polish.
Next:

1. **VAT/tax codes with invoice lines.** Configurable tax codes and invoice
   lines so totals split into VATable, exempt and zero-rated amounts (the exact
   rules are pending accountant validation).
2. **Weighted-average unit cost.** Stock movements store unit and extended
   cost, and the valuation report reconciles to the balances.
3. **Payment allocation.** One payment allocated across several invoices;
   credit notes optional.

## Explicitly out of scope for now

Email provider, monitoring/alerts, load testing, period close, aging reports,
automated migrations in deploy, and a full accounting ledger. These are known
gaps, deliberately deferred for now.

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
- Expenses, the dashboard and the notifications bell are sample UI without an
  API.
- Quotations have no stock effect and do not convert to sales orders.
- Warehouse codes are globally unique while branch codes are unique per
  company.
