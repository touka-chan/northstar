/**
 * Sales and finance demo documents (SRS §7.3 order-to-cash, §8.2 statuses).
 *
 * Single source of truth for sales orders, invoices and payments: the
 * registry tables and the detail screens all derive from these records.
 * Invoice status derives from issue date, due date and posted payments,
 * exactly as the SRS describes.
 */

import { formatPHP0 } from "./format";

export const DEMO_TODAY = "2026-12-06";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-06" → "Dec 06" (deterministic, no timezone math). */
export function isoLabel(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${MONTHS[month - 1]} ${String(day).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Sales orders                                                       */
/* ------------------------------------------------------------------ */

export type SoStatus = "Draft" | "Confirmed" | "Partially Fulfilled" | "Fulfilled" | "Cancelled" | "Returned";

export interface SoLine {
  sku: string;
  name: string;
  ordered: number;
  reserved: number;
  fulfilled: number;
  unitPrice: number;
}

export interface SalesOrderDoc {
  no: string;
  customer: string;
  warehouse: string;
  status: SoStatus;
  dateISO: string;
  requestedBy: string;
  lines: SoLine[];
  invoiceNo?: string;
}

const soLine = (sku: string, name: string, ordered: number, reserved: number, fulfilled: number, unitPrice: number): SoLine => ({
  sku,
  name,
  ordered,
  reserved,
  fulfilled,
  unitPrice,
});

export const salesOrderDocs: SalesOrderDoc[] = [
  {
    no: "SO-2026-0210",
    customer: "Northgate Retail",
    warehouse: "MNL-MAIN",
    status: "Confirmed",
    dateISO: "2026-12-05",
    requestedBy: "K. Tan",
    invoiceNo: "INV-2026-0311",
    lines: [
      soLine("MON-24-IPS", '24" IPS Monitor', 10, 10, 0, 8990),
      soLine("KBM-ERG-01", "Ergonomic Keyboard", 20, 20, 0, 2890),
      soLine("LOG-M185", "Wireless Mouse", 25, 25, 0, 1490),
    ],
  },
  {
    no: "SO-2026-0209",
    customer: "Bayview Offices",
    warehouse: "QC-MAIN",
    status: "Partially Fulfilled",
    dateISO: "2026-12-04",
    requestedBy: "K. Tan",
    invoiceNo: "INV-2026-0309",
    lines: [
      soLine("CB-HDMI-2M", "HDMI Cable 2m", 100, 100, 60, 420),
      soLine("HUB-USB-C4", "USB-C Hub 4-in-1", 20, 20, 0, 1750),
    ],
  },
  {
    no: "SO-2026-0208",
    customer: "Summit Trading",
    warehouse: "CV-MAIN",
    status: "Fulfilled",
    dateISO: "2026-12-01",
    requestedBy: "K. Tan",
    invoiceNo: "INV-2026-0310",
    lines: [
      soLine("UPS-650VA", "UPS 650VA", 30, 30, 30, 2990),
      soLine("MON-24-IPS", '24" IPS Monitor', 15, 15, 15, 8990),
      soLine("PRN-LSR-01", "Laser Printer", 5, 5, 5, 12450),
    ],
  },
  {
    no: "SO-2026-0207",
    customer: "Metro Supply Co.",
    warehouse: "MNL-MAIN",
    status: "Draft",
    dateISO: "2026-12-05",
    requestedBy: "K. Tan",
    invoiceNo: "INV-2026-0308",
    lines: [soLine("CB-HDMI-2M", "HDMI Cable 2m", 50, 0, 0, 420), soLine("LOG-M185", "Wireless Mouse", 20, 0, 0, 1490)],
  },
  {
    no: "SO-2026-0206",
    customer: "Greenfield Schools",
    warehouse: "MNL-MAIN",
    status: "Cancelled",
    dateISO: "2026-11-29",
    requestedBy: "K. Tan",
    invoiceNo: "INV-2026-0307",
    lines: [
      soLine("KBM-ERG-01", "Ergonomic Keyboard", 40, 0, 0, 2890),
      soLine("STAND-AL-01", "Aluminum Laptop Stand", 10, 0, 0, 2450),
    ],
  },
];

export const findSalesOrder = (no: string): SalesOrderDoc | undefined =>
  salesOrderDocs.find((doc) => doc.no === no);

export const soTotal = (doc: SalesOrderDoc): number =>
  doc.lines.reduce((sum, line) => sum + line.ordered * line.unitPrice, 0);

export const soOrdered = (doc: SalesOrderDoc): number =>
  doc.lines.reduce((sum, line) => sum + line.ordered, 0);

export const soReserved = (doc: SalesOrderDoc): number =>
  doc.lines.reduce((sum, line) => sum + line.reserved, 0);

export const soFulfilled = (doc: SalesOrderDoc): number =>
  doc.lines.reduce((sum, line) => sum + line.fulfilled, 0);

export const soOutstanding = (doc: SalesOrderDoc): number => soOrdered(doc) - soFulfilled(doc);

export const soProgress = (doc: SalesOrderDoc): number => {
  const ordered = soOrdered(doc);
  return ordered === 0 ? 0 : Math.round((soFulfilled(doc) / ordered) * 100);
};

/* ------------------------------------------------------------------ */
/* Invoices and payments                                              */
/* ------------------------------------------------------------------ */

export type InvoiceStatus = "Draft" | "Issued" | "Partially Paid" | "Paid" | "Overdue" | "Voided";
export type PaymentStatus = "Posted" | "Pending" | "Reversed";

export interface InvoiceDoc {
  no: string;
  salesOrder: string;
  customer: string;
  issueISO: string;
  dueISO: string;
  voided?: boolean;
}

export interface PaymentEntry {
  no: string;
  invoiceNo: string;
  dateISO: string;
  method: "Cash" | "Bank transfer" | "Check" | "GCash";
  reference: string;
  amount: number;
  status: PaymentStatus;
}

export const invoiceDocs: InvoiceDoc[] = [
  { no: "INV-2026-0311", salesOrder: "SO-2026-0210", customer: "Northgate Retail", issueISO: "2026-12-01", dueISO: "2026-12-31" },
  { no: "INV-2026-0310", salesOrder: "SO-2026-0208", customer: "Summit Trading", issueISO: "2026-11-28", dueISO: "2026-12-28" },
  { no: "INV-2026-0309", salesOrder: "SO-2026-0209", customer: "Bayview Offices", issueISO: "2026-11-25", dueISO: "2026-12-02" },
  { no: "INV-2026-0308", salesOrder: "SO-2026-0207", customer: "Metro Supply Co.", issueISO: "2026-12-02", dueISO: "2027-01-01" },
  { no: "INV-2026-0307", salesOrder: "SO-2026-0206", customer: "Greenfield Schools", issueISO: "2026-11-20", dueISO: "2026-12-20", voided: true },
];

export const paymentEntries: PaymentEntry[] = [
  { no: "PAY-2026-0182", invoiceNo: "INV-2026-0310", dateISO: "2026-12-02", method: "Bank transfer", reference: "BDO-44219", amount: 200000, status: "Posted" },
  { no: "PAY-2026-0181", invoiceNo: "INV-2026-0311", dateISO: "2026-12-01", method: "Cash", reference: "OR-88213", amount: 100000, status: "Posted" },
  { no: "PAY-2026-0180", invoiceNo: "INV-2026-0308", dateISO: "2026-11-30", method: "Bank transfer", reference: "BPI-77120", amount: 50800, status: "Pending" },
  { no: "PAY-2026-0179", invoiceNo: "INV-2026-0309", dateISO: "2026-11-28", method: "Check", reference: "CHK-10233", amount: 50000, status: "Posted" },
  { no: "PAY-2026-0178", invoiceNo: "INV-2026-0310", dateISO: "2026-11-25", method: "Cash", reference: "OR-88190", amount: 86800, status: "Posted" },
];

export const findInvoice = (no: string): InvoiceDoc | undefined =>
  invoiceDocs.find((doc) => doc.no === no);

export const invoiceTotal = (invoice: InvoiceDoc): number => {
  const order = findSalesOrder(invoice.salesOrder);
  return order ? soTotal(order) : 0;
};

export const invoicePaid = (invoice: InvoiceDoc, extra: PaymentEntry[] = []): number =>
  [...paymentEntries, ...extra]
    .filter((entry) => entry.invoiceNo === invoice.no && entry.status === "Posted")
    .reduce((sum, entry) => sum + entry.amount, 0);

export const invoiceBalance = (invoice: InvoiceDoc, extra: PaymentEntry[] = []): number =>
  invoiceTotal(invoice) - invoicePaid(invoice, extra);

export const isOverdue = (invoice: InvoiceDoc): boolean =>
  !invoice.voided && invoice.dueISO < DEMO_TODAY && invoiceBalance(invoice) > 0;

export function invoiceStatus(invoice: InvoiceDoc, extra: PaymentEntry[] = []): InvoiceStatus {
  if (invoice.voided) return "Voided";
  const balance = invoiceBalance(invoice, extra);
  const paid = invoicePaid(invoice, extra);
  if (balance <= 0) return "Paid";
  if (invoice.dueISO < DEMO_TODAY) return "Overdue";
  if (paid > 0) return "Partially Paid";
  return "Issued";
}

export const paymentsFor = (invoiceNo: string, extra: PaymentEntry[] = []): PaymentEntry[] =>
  [...paymentEntries, ...extra]
    .filter((entry) => entry.invoiceNo === invoiceNo)
    .sort((a, b) => b.dateISO.localeCompare(a.dateISO));

export const invoiceAmountLabel = (invoice: InvoiceDoc): string => formatPHP0(invoiceTotal(invoice));
