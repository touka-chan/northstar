# Northstar ERP - SRS Addendum

Status: draft for review
Sources: `Northstar_ERP_Comprehensive_SRS.docx` v2.0, `Northstar_ERP_Review_Corrected.md`, and the code in `apps/api` / `apps/web` as reviewed on branch `review/phase-1`.
Legend: **Must / Should / Later** as in the SRS. **Later** items are pending accountant validation.

This addendum has two parts:

- **Part A - SRS catch-up**: capabilities that already exist in the code but are not documented in the SRS. The SRS must document them; nothing here is proposed for rebuilding.
- **Part B - To build**: only items the code review marked as Lacks or Partly (plus the review's Should/Later items, kept at their priority).

---

# Part A - SRS catch-up (already in code)

## A.1 Quotations

**In code:** `Quotation` and `QuotationItem` models, `/api/quotations` (list, get, create, status change), guarded by `quotation.read` / `sales_order.create`.

**Document in SRS §9.2 and §8.2:**

```
quotations: id, company_id, customer_id, branch_id, number, status, valid_until,
  notes, created_at, updated_at
quotation_items: id, quotation_id, product_id, quantity, unit_price

Statuses: Draft, Sent, Accepted, Rejected, Expired
Rules: a quotation has no stock or ledger effect; accepting it does not create a
sales order automatically (conversion is a future requirement).
```

**Also add:** FR-SALES-016 *Must*: Quotations can be created and their status changed; they never affect stock or balances.

## A.2 Stock counts

**In code:** `StockCount` and `StockCountItem`, `/api/stock-counts` (create from warehouse balances, save counted lines, approve, post), guarded by `stock_count.read` / `inventory.adjust`.

**Document in SRS §9.2 and §8.2:**

```
stock_counts: id, company_id, warehouse_id, number, status, counted_by,
  approved_by, post_key, notes, created_at, updated_at
stock_count_items: id, stock_count_id, product_id, system_quantity, counted_quantity

Implemented statuses: Counting -> Approved -> Posted
Rules: every line must be counted before approval; variance movements are posted
only after approval and reference the count (source_type = StockCount).
```

## A.3 Sales dispatch document

**In code:** `SalesDispatch` (number, warehouse, posted_by, posted_at) with a **unique `idempotency_key`**, created when a sales order is dispatched; dispatch deducts on-hand stock and releases the reservation.

**Document in SRS §9.2 and BR-008:**

```
deliveries / sales_dispatches: id, company_id, sales_order_id, warehouse_id,
  number, idempotency_key (unique), dispatched_by, posted_at
Rules: retrying a dispatch with the same idempotency key returns the original
result and never deducts stock twice.
```

## A.4 Goods receipt damaged quantity

**In code:** `GoodsReceiptItem` stores `received`, `accepted`, `rejected` and `damaged`.

**Document:** add `qty_damaged` to the `goods_receipt_items` definition (§9.2) and state in FR-WH-003 that accepted + rejected + damaged must equal received.

## A.5 In-transit quantity

**In code:** `InventoryBalance.inTransit`. Transfer dispatch removes stock from the source and adds it to the destination's in-transit quantity; receiving moves it from in-transit to on-hand.

**Document:** add `in_transit` to `inventory_balances` (§9.2) and define in §8.3 that in-transit belongs to the destination warehouse until received.

## A.6 Derived invoice statuses

**In code:** invoice status is never stored; it is derived from the due date and posted payments: `Issued`, `Partially Paid`, `Paid`, `Overdue`, `Voided`.

**Document in §8.2:** replace "unpaid" with `Issued`, and state that `Overdue` and `Partially Paid` are derived.

## A.7 Other capabilities already in code that the SRS should mention

- `sessions` (revocable server-side sessions) and `password_reset_tokens` (hashed, single use).
- Idempotency keys on goods receipts, transfers and stock-count postings, in addition to dispatches.
- `PurchaseOrder.approved_by` / `approved_at` and `PurchaseOrderItem.quantity_received`.
- `stock_movements.source_type` / `source_id` linking every posted movement to its document.
- `user_branch_access` (branch and optional warehouse scope).
- Immutable audit events for sign-in, sign-out, password reset, role changes and every document write.

---

# Part B - To build

## B.1 Security and integrity (Must)

- **B.1.1 Block self-approval.** FR-APP-006: a user cannot approve a document they requested. The API currently allows an administrator to approve their own PO.
- **B.1.2 Enforce master-data status in postings.** FR-INV-024: inactive products, suppliers, customers, branches and warehouses cannot be used in new documents. Currently no posting path checks `status`.
- **B.1.3 Database invariants.** BR-026: hard database CHECK constraints for `on_hand >= 0`, `reserved >= 0` and `in_transit >= 0`. `reserved <= on_hand` is a service-layer policy, not a DB constraint: new reservations and dispatches are blocked when they exceed available stock, while stock adjustments that drop on-hand below reserved are allowed and automatically flag the affected orders. This policy is an open question (see Open questions).
- **B.1.4 Document number uniqueness under concurrency.** FR-SEQ-001: numbers are generated per service (max + 1) and protected only by unique constraints. Add retry on conflict and, in Phase 4, a `document_sequences` table.

## B.2 Costing and valuation (Must)

**Why:** the SRS §11 has an inventory valuation report but movements carry no cost.

```
FR-INV-017 Must: Every stock movement stores unit_cost and extended_cost.
FR-INV-019 Must: A costing method (weighted average by default) is configured
before inventory valuation is used.
Field additions: stock_movements.unit_cost, stock_movements.extended_cost;
settings.costing_method.
```

## B.3 Reservation entity and lifecycle (Must)

```
FR-INV-023 Must: Reservations are traceable to their source document and are
released on cancellation, reduced on partial dispatch, and expire per policy.
reservations: id, company_id, product_id, warehouse_id, source_type, source_id,
  quantity, status, expires_at
```

## B.4 Payment allocation (Must)

```
FR-PAY-009 Must: One payment can be allocated across multiple invoices.
payment_allocations: id, payment_id, invoice_id, amount
```

## B.5 Returns and credit/debit notes (Must)

```
FR-SALES-017 Must: A sales return is recorded against an original invoice, posts
a compensating stock movement and generates a credit note.
FR-PUR-012 Must: Purchase returns generate a debit note.
sales_returns / sales_return_items / credit_notes / debit_notes (see §9.2)
```

## B.6 Supplier invoices and payables (Must)

```
FR-PUR-011 Must: A supplier invoice is recorded against a PO or receipt and
creates a payable with a due date.
supplier_invoices: id, company_id, supplier_id, purchase_order_id, number,
  issue_date, due_date, total, paid, status
```

## B.7 Approval rules and comments (Must)

```
FR-APP-005 Must: Approval rules are configurable per document type by amount,
branch and role.
approval_rules: id, company_id, document_type, min_amount, max_amount, branch_id,
  role_id, sequence
approvals.comments: add a comments column.
```

## B.8 Document sequences (Must)

```
FR-SEQ-002 Must: Sequences support prefix, year, padding and reset policy.
document_sequences: id, company_id, document_type, prefix, next_number, padding, year
```

## B.9 Attachments (Must)

```
FR-ATT-001 Must: Supporting documents are stored as attachments linked to a
record with type/size validation and access control.
attachments: id, company_id, entity_type, entity_id, file_name, mime_type, size,
  stored_path, uploaded_by
```

## B.10 Opening stock workflow (Must)

```
FR-INV-016 Must: Opening balances are imported against a validated template,
reviewed, approved and posted as opening movements.
```

## B.11 Expense module (Must)

```
FR-FIN-007 Must: Expenses record payee, category, branch, date, amount,
reference and attachment, and follow approval thresholds.
expense_categories: id, company_id, name
expenses additions: payee, attachment link, category via expense_categories
```

## B.12 Receipt reversal (Must)

```
FR-PUR-013 Must: Goods receipts can be reversed with a reason; the system
handles stock that was already sold.
```

## B.13 Transfer controls (Must)

```
FR-INV-021 Must: Approved transfers reserve source stock until dispatch or cancellation.
FR-INV-022 Must: Transfer discrepancies are resolved by write-off, return to
source, or found/adjust, each with a movement type, reason and permission.
warehouse_transfer_items: qty_rejected, qty_missing
transfer_discrepancies: id, transfer_item_id, qty_rejected, qty_missing, reason,
  resolution, resolved_by, resolved_at
```

## B.14 Stock count controls (Must)

```
FR-INV-020 Must: A stock count applies a defined cut-off or freeze.
FR-COUNT-007 Must: Counters can work blind (system quantities hidden).
stock_count_items.reason (variance reason)
Statuses: add Recount and Rejected.
```

## B.15 Settings for stock policy (Must)

```
FR-ADMIN-004 Must: Negative-stock and over-receipt policies are configurable.
```

## B.16 Tax fields (Must, but rules pending accountant validation)

```
FR-TAX-001 Must: Products carry a tax code; invoices compute VATable, VAT-exempt
and zero-rated amounts.
tax_codes: id, company_id, code, name, rate, kind
```

## B.17 Backup and recovery (Must)

```
FR-ADMIN-005 Must: Backup and restore procedures and RPO/RTO are documented and tested.
```

## B.18 Should items (after Must)

- AR aging and statements of account (FR-AR-001)
- AP aging and payment scheduling (FR-AP-001)
- Customer credit limits (FR-PAY-010)
- Period close and posting locks (FR-PERIOD-001)
- Price lists / customer pricing
- Approval delegation (FR-APP-007)
- Unit-of-measure conversion (base vs. pack)
- Email notification delivery
- Write-offs (bad debt, obsolete stock)
- Backorder view
- Cash and bank accounts
- Data import/export beyond products

## B.19 Later items (pending accountant validation)

- BIR-format invoice printing and registration details
- Withholding tax certificates

## B.20 Could / Future

- Could: batch/lot/serial/expiry tracking
- Future: barcode scanning and labels, consignment stock, multi-currency, payroll/GL (excluded by SRS §5.2)

---

# Open questions (client and accountant)

From the corrected review, Section 6, plus two questions raised in this review round.
Items blocked by these questions are tagged **"Blocked by open question"** in `backlog.md`.
Tax and BIR questions are **pending accountant validation**.

1. Costing method: weighted average or FIFO? (blocks BL-021; default weighted average proposed)
2. Is the company VAT-registered, and which tax treatments apply to its products? (pending accountant validation; blocks BL-035)
3. Which BIR invoicing and registration requirements currently apply, including EOPT changes? (pending accountant validation)
4. Is negative stock allowed, and what is the over-receipt tolerance?
5. When is the invoice issued: at order confirmation, at dispatch, or on request?
6. Do reservations happen at confirmation, and when do they expire?
7. Can a branch sell from another branch's warehouse?
8. What are the approval thresholds per document type, branch and role?
9. How should a missing transfer quantity normally be resolved? (blocks BL-026)
10. `reserved <= on_hand`: hard-block overselling, or allow it with flagged orders? Current proposal: service-layer block for new reservations and dispatches; adjustments may drop on-hand below reserved and flag the affected orders. (blocks BL-003)
11. Stock count cut-off mechanism: for the MVP, propose a **warehouse posting freeze during the count**; a snapshot-baseline approach can follow later. (blocks BL-025)
