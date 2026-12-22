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

## Endpoints done in session 1

| Endpoint | Column matched |
|---|---|
| `GET /inventory/balances` | `Warehouse.branchId` of each balance |
| `GET /inventory/movements` | `Warehouse.branchId` of each movement |
| `GET /purchase-orders` | `PurchaseOrder.branchId` |
| `GET /sales-orders` | `SalesOrder.branchId` |
| `GET /invoices` | `Invoice.branchId` (already had the parameter, now via the shared helper) |
| `GET /payments` | `Invoice.branchId` of the payment's invoice |

Proven by `apps/api/test/branch-filter.e2e-spec.ts`: per endpoint a company-wide
user filtered by MNL gets exactly the MNL rows, a scoped user (MNL only)
filtering QC gets 403 while MNL works, no filter is unchanged, and unknown or
malformed values are 400.

## TODO for session 2

Every other branch-owned list endpoint, found by reading the controllers:

- `GET /goods-receipts` (branch of the purchase order / warehouse)
- `GET /transfers` (**matches either side**: source or destination branch)
- `GET /stock-counts` (branch of the warehouse)
- `GET /quotations` (`Quotation.branchId`)
- `GET /employees` (`Employee.branchId`)
- `GET /audit-logs` (already accepts `branch`, keep it on the shared helper)
- `GET /reports/*` (branch-aware report queries, if they accept a branch)

Session 2 also covers the web side: API clients sending the selected branch and
re-fetching when the selector changes.
