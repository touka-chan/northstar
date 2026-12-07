# Northstar ERP - Backlog

Ordered by dependency and by the agreed priority waves:

1. **Wave 1 - Security and integrity fixes** (must land first)
2. **Wave 2 - Test debt** (must exist before any Phase 4 schema change)
3. **Must items** from the corrected review
4. **Should**, then **Later** (pending accountant validation), then **Could/Future**

Milestones follow SRS §20 (M2-M8). Effort: S (≤1 day), M (2-4 days), L (1+ week) for one developer.

---

## Wave 1 - Security and integrity (M2)

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-001 | Block self-approval | Approvals | FR-APP-006 | Must | - | S | A user cannot approve a PO they requested (400/403); another approver succeeds; e2e test covers both. |
| BL-002 | Enforce master-data status in postings | All | FR-INV-024 | Must | - | M | Inactive product/supplier/customer/branch/warehouse is rejected in PO, SO, quotation, adjustment, transfer, receipt paths with a clear message; tests per path. |
| BL-003 | DB invariants for balances | Inventory | BR-026 | Must | - | S | Hard CHECK for `onHand >= 0`, `reserved >= 0`, `inTransit >= 0`. `reserved <= onHand` stays a service policy: new reservations/dispatches block above available; adjustments below reserved are allowed but flag affected orders. **Blocked by open question (reserved policy).** |
| BL-004 | Document number uniqueness under concurrency | Platform | FR-SEQ-001 | Must | - | M | Parallel creates never produce duplicate numbers (unique + retry); test fires 5 concurrent creates and asserts 5 distinct numbers. |

## Wave 2 - Test debt (gate for Phase 4)

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-005 | Committed transfer e2e tests | Inventory | §18.1 | Must | BL-003 | M | `apps/api/test/transfers.e2e-spec.ts`: dispatch moves stock to in-transit, partial receive posts only received units, final receive clears in-transit; passes in CI. |
| BL-006 | Committed partial goods-receipt test | Purchasing | §18.1 | Must | - | S | Receive 60 of 100, then 40; PO becomes Received; stock +100 exactly. |
| BL-007 | Committed idempotent dispatch retry test | Sales | BR-008 | Must | - | S | Same idempotency key twice returns the original result and deducts once. |
| BL-008 | Committed concurrent dispatch/receipt tests | Sales/Inventory | NFR-REL-01 | Must | - | M | Two parallel postings serialize; no lost update, no negative stock, final quantity correct. |
| BL-009 | Committed payment allocation limit test | Finance | FR-PAY-005 | Must | - | S | Allocation above the invoice balance is rejected (400); valid allocation reduces the balance. |
| BL-010 | Committed duplicate SKU 409 test | Catalog | FR-PROD-002 | Must | - | S | Creating the same SKU twice returns 409 and keeps one product. |

---

## M2 - Foundation

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-011 | Approval rules and comments | Approvals | FR-APP-005 | Must | BL-001 | L | `approval_rules` table; rules evaluated by amount/branch/role; approval records comments; covered by e2e. |
| BL-012 | Document sequences | Platform | FR-SEQ-002 | Must | BL-004 | M | `document_sequences`; all documents use it; no duplicates under concurrency. |
| BL-013 | Attachments | Platform | FR-ATT-001 | Must | - | M | Upload/list/download with type/size limits and permission checks; linked to PO, expense and receipts. |
| BL-014 | MFA for privileged users | Auth | FR-AUTH-009 | Should | - | M | Enroll/verify/recovery; users with `mfa_secret` must present a second factor at login. (FR-AUTH-009 is a Should in the SRS.) |
| BL-015 | Backup/restore runbook | Ops | FR-ADMIN-005 | Must | - | M | Documented RPO/RTO, restore drill executed and recorded. |
| BL-016 | Approval delegation | Approvals | FR-APP-007 | Should | BL-011 | M | An approver can delegate for a date range; audit records it. |
| BL-017 | Email notification delivery | Platform | §13 | Should | - | M | Invitations, approvals and password resets send email when SMTP is configured. |

## M3 - Master data

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-018 | Unit-of-measure conversion | Catalog | FR-PROD-006 | Should | - | M | A unit can define a base factor (e.g. 1 box = 12 pcs); quantities convert consistently. |
| BL-019 | Product CSV import with preview | Catalog | FR-PROD-008 | Should | BL-002 | M | Rows validate before commit; duplicate/invalid rows reported; nothing partial. |
| BL-020 | Positions entity | HR | FR-HR-003 | Must (minor gap) | - | S | Departments and positions are maintained as records. |

## M4 - Inventory

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-021 | Costing fields and valuation | Inventory | FR-INV-017 | Must | BL-003 | L | Movements store unit/extended cost; weighted-average valuation report reconciles to balances. **Blocked by open question (costing method; weighted average proposed).** |
| BL-022 | Reservation entity and lifecycle | Inventory | FR-INV-023 | Must | BL-008 | M | Every reservation traces to its document; released on cancel, reduced on dispatch. |
| BL-023 | Quarantined balance | Inventory | FR-INV-002 | Must | BL-003 | S | Damaged/quarantined stock is tracked separately from available stock. |
| BL-024 | Opening stock workflow | Inventory | FR-INV-016 | Must | BL-012, BL-013, BL-021 | L | Template import, validation, approval and posting as opening movements; balances = ledger. |
| BL-025 | Stock count controls | Inventory | FR-INV-020, FR-COUNT-007 | Must | BL-022 | M | Cut-off/freeze, blind counting, variance reasons and Recount/Rejected statuses work. **Blocked by open question (cut-off mechanism; MVP: warehouse posting freeze).** |
| BL-026 | Transfer reservation and discrepancy resolution | Inventory | FR-INV-021, FR-INV-022 | Must | BL-005 | M | Approved transfers reserve source stock; rejected/missing qty resolved with reason and permission. **Blocked by open question (missing-qty resolution).** |
| BL-027 | Negative-stock and over-receipt policy settings | Inventory | FR-ADMIN-004 | Must | - | S | Settings change behaviour; tests cover both allow and block. |
| BL-028 | Batch/serial/expiry tracking | Inventory | FR-INV-002 | Could | BL-021 | L | Optional lot/serial records per movement. |

## M5 - Purchasing

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-029 | Requisitions | Purchasing | FR-PUR-002 | Must | BL-011 | M | Requisition create/approve; converting to a PO keeps lines. |
| BL-030 | Supplier invoices and payables | Purchasing | FR-PUR-011 | Must | - | L | Supplier invoice against a PO/receipt; payable due date; AP aging possible. |
| BL-031 | Goods receipt reversal | Purchasing | FR-PUR-013 | Must | BL-021 | M | Reversal posts compensating movements; refuses if stock is already consumed, with a clear message. |
| BL-032 | Purchase returns and debit notes | Purchasing | FR-PUR-012 | Must | BL-030 | M | Return against a receipt; stock decreases; debit note reduces the payable. |

## M6 - Sales

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-033 | Delivery lines and status | Sales | FR-WH-006-009 | Must | - | M | Deliveries have items, status and delivery reference; discrepancies recorded. |
| BL-035 | Tax fields (pending accountant validation) | Sales | FR-TAX-001 | Must | - | M | Tax codes on products; invoice totals split VATable/exempt/zero-rated; rules reviewed by the accountant. **Blocked by open question (tax rules; pending accountant validation).** |
| BL-036 | Customer credit limits | Sales | FR-PAY-010 | Should | - | M | Confirmation above the limit is blocked unless `credit_limit.override`. |
| BL-037 | Backorder view | Sales | §11 | Should | - | S | Outstanding sales lines are visible per customer and warehouse. |

## M7 - Finance and reporting

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-038 | Expense module | Finance | FR-FIN-007 | Must | BL-011, BL-013 | L | Payee, category, attachment, branch and approval threshold; posted expenses appear in the summary report. |
| BL-039 | Payment allocation across invoices | Finance | FR-PAY-009 | Must | BL-009 | M | One payment allocates to several invoices; over-allocation blocked; balances correct. |
| BL-034 | Sales returns and credit notes | Sales | FR-SALES-017 | Must | BL-039 | L | Return against an invoice, restock movement, credit note reduces the balance; over-return blocked. |
| BL-040 | AR/AP aging | Finance | FR-AR-001, FR-AP-001 | Should | BL-030, BL-039 | M | Aged buckets per customer/supplier reconcile to outstanding amounts. |
| BL-041 | Period close and posting locks | Finance | FR-PERIOD-001 | Should | - | M | Closed periods reject postings unless `period.reopen`. |
| BL-042 | Cash and bank accounts | Finance | FR-PAY-004 | Should | - | M | Payments reference an account; balances per account. |
| BL-043 | Write-offs | Finance | FR-FIN-008 | Should | BL-040 | S | Bad-debt and obsolete-stock write-offs are posted, approved and audited. |
| BL-044 | Data import/export | Platform | FR-REP-006 | Should | - | M | CSV import for customers/suppliers and a full export of key tables. |
| BL-045 | BIR printing and withholding (pending accountant validation) | Finance | FR-TAX-002 | Later | BL-035 | M | Accountant-approved format only; no legal claims until signed off. |

## M8 - Quality and release

| ID | Title | Module | SRS | Pri | Depends on | Effort | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| BL-046 | ESLint configuration | Quality | NFR-MAINT-01 | Must | - | S | `npm run lint` passes for api and web in CI. |
| BL-047 | Shared RBAC/scope package | Platform | §9.2 | Should | - | M | `packages/shared` owns role, permission and scope constants; web, API and seed import it. |
| BL-048 | Performance/load test | Quality | NFR-PERF-01 | Should | BL-021 | M | p95 ≤ 2s on agreed pages with the pilot dataset; results recorded. |
| BL-049 | Accessibility audit (WCAG 2.2 AA) | Web | NFR-ACC-01 | Should | - | M | Keyboard-only pass and automated checks on key workflows; findings fixed or filed. |
