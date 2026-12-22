# Branch filter (API)

The optional `branch` query parameter (a branch **code**, like the audit log
filter) narrows branch-owned list endpoints to one branch.

## Helper and convention

- `apps/api/src/common/branch-filter.ts` - `resolveBranchFilter(prisma, scope, actor, branchCode?)`
  resolves the code to a branch id of the caller's company, then calls
  `BranchScopeService.assertBranch`. Returns `undefined` for "all branches".
- `apps/api/src/common/dto/branch-filter.dto.ts` - the shared `BranchFilterDto`
  (`branch?: string`, validated by the global whitelist pipe).

Rules:

- It can only **narrow**. Each endpoint keeps its own per-user scope clause; the
  filter merely adds a branch id the caller is already allowed to see.
- A scoped user asking for a branch it is not assigned to gets **403** (the
  `assertBranch` convention). No data from that branch is ever returned.
- Unknown branch code: **400**. Malformed value (not letters/digits/hyphens):
  **400** from DTO validation. Never a 500.

## Endpoints with the filter

| Endpoint | Column matched |
|---|---|
| `GET /inventory/balances` | `Warehouse.branchId` of each balance |
| `GET /inventory/movements` | `Warehouse.branchId` of each movement |
| `GET /purchase-orders` | `PurchaseOrder.branchId` |
| `GET /sales-orders` | `SalesOrder.branchId` |
| `GET /invoices` | `Invoice.branchId` |
| `GET /payments` | `Invoice.branchId` of the payment's invoice |
| `GET /goods-receipts` | `Warehouse.branchId` of the receipt |
| `GET /transfers` | **either side**: source OR destination warehouse branch |
| `GET /stock-counts` | `Warehouse.branchId` of the count |
| `GET /quotations` | `Quotation.branchId` |

Proven by `apps/api/test/branch-filter.e2e-spec.ts`: per endpoint a company-wide
user filtered by MNL gets exactly the MNL rows, a scoped user (MNL only)
filtering QC gets 403, no filter is unchanged, and unknown or malformed values
are 400. Transfers are additionally proven to match both sides (an MNL→QC
transfer appears under MNL and QC, never CV).

## Intentionally not changed

| Endpoint | Why |
|---|---|
| `GET /audit-logs` | Already has the `branch` filter. The helper answers **400** for an unknown code where this endpoint answers **404**; moving it would change behaviour for current callers, so it stays. |
| `GET /employees` | Already branch-filtered with its own 404 convention. Unifying it with the helper is a later cleanup, not a functional gap. |
| `GET /reports/*` | Aggregates (not list rows) that already resolve the `branch` filter themselves. |

## Web side

The sidebar selector (`scope-provider`) is read by the inventory-balances,
purchase-order, sales-order and invoice data hooks. They send
`branch=<CODE>` through the shared `withBranch` helper
(`apps/web/src/lib/branch-query.ts`) and list `branch` in their effect
dependencies, so switching re-fetches and never shows stale rows. The
Inventory client-side warehouse filter was removed: the server filter drives
the rows, KPIs and counts.

Screens still ignoring the selector (the sidebar note says so): payments,
transfers, stock counts, goods receipts, quotations and inventory movements.
