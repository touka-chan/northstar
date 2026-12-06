/**
 * Typed demo documents shared by every screen that shows them.
 *
 * The SRS (Northstar ERP v2.0) defines the document lifecycles in §8.2.
 * Single source of truth: the dashboard, the module tables and the detail
 * screens all derive from these records, so a PO can never show a different
 * amount on two pages. All records are synthetic.
 */

import { formatPHP0 } from "./format";

export type PoStatus =
  | "Draft"
  | "Submitted"
  | "Approved"
  | "Partially Received"
  | "Received"
  | "Closed"
  | "Rejected"
  | "Overdue";

export interface PoLine {
  sku: string;
  name: string;
  unit: string;
  ordered: number;
  received: number;
  unitCost: number;
}

export interface PoDoc {
  no: string;
  supplier: string;
  destination: string;
  status: PoStatus;
  expectedISO: string;
  expectedLabel: string;
  createdAt: string;
  requestedBy: string;
  approvedBy?: string;
  terms: string;
  lines: PoLine[];
  receipt?: { no: string; date: string };
}

const line = (
  sku: string,
  name: string,
  unit: string,
  ordered: number,
  received: number,
  unitCost: number
): PoLine => ({ sku, name, unit, ordered, received, unitCost });

export const poDocuments: PoDoc[] = [
  {
    no: "PO-2026-0187",
    supplier: "Apex Computer Trading",
    destination: "MNL-MAIN",
    status: "Submitted",
    expectedISO: "2026-12-09",
    expectedLabel: "Dec 09",
    createdAt: "Dec 04, 2026",
    requestedBy: "M. Santos",
    terms: "Net 30",
    lines: [
      line("MON-24-IPS", '24" IPS Monitor', "Piece", 20, 0, 8990),
      line("PRN-LSR-01", "Laser Printer", "Piece", 10, 0, 12450),
      line("NET-SW-08", "8-Port Network Switch", "Piece", 30, 0, 3180),
    ],
  },
  {
    no: "PO-2026-0182",
    supplier: "Manila Cable Supply",
    destination: "MNL-MAIN",
    status: "Approved",
    expectedISO: "2026-12-08",
    expectedLabel: "Dec 08",
    createdAt: "Dec 03, 2026",
    requestedBy: "A. Alvarez",
    approvedBy: "B. Tan",
    terms: "Net 15",
    lines: [
      line("CB-HDMI-2M", "HDMI Cable 2m", "Piece", 80, 0, 420),
      line("HUB-USB-C4", "USB-C Hub 4-in-1", "Piece", 40, 0, 1750),
      line("KBM-ERG-01", "Ergonomic Keyboard", "Piece", 12, 0, 2890),
    ],
  },
  {
    no: "PO-2026-0176",
    supplier: "Northport Office Depot",
    destination: "QC-MAIN",
    status: "Partially Received",
    expectedISO: "2026-12-05",
    expectedLabel: "Dec 05",
    createdAt: "Nov 29, 2026",
    requestedBy: "J. Reyes",
    approvedBy: "B. Tan",
    terms: "Net 30",
    receipt: { no: "GR-2026-0091", date: "Dec 02, 2026" },
    lines: [
      line("KBM-ERG-01", "Ergonomic Keyboard", "Piece", 20, 20, 2890),
      line("LOG-M185", "Wireless Mouse", "Piece", 40, 40, 1490),
      line("KB-USB-001", "USB Keyboard", "Piece", 40, 0, 1260),
    ],
  },
  {
    no: "PO-2026-0171",
    supplier: "Cavitex Hardware",
    destination: "CV-MAIN",
    status: "Received",
    expectedISO: "2026-12-04",
    expectedLabel: "Dec 04",
    createdAt: "Nov 26, 2026",
    requestedBy: "L. Cruz",
    approvedBy: "R. Dela Cruz",
    terms: "COD",
    receipt: { no: "GR-2026-0090", date: "Dec 01, 2026" },
    lines: [
      line("UPS-650VA", "UPS 650VA", "Piece", 15, 15, 2990),
      line("HUB-USB-C4", "USB-C Hub 4-in-1", "Piece", 15, 15, 1750),
    ],
  },
  {
    no: "PO-2026-0169",
    supplier: "Bluewave Logistics",
    destination: "MNL-MAIN",
    status: "Draft",
    expectedISO: "2026-12-12",
    expectedLabel: "Dec 12",
    createdAt: "Dec 05, 2026",
    requestedBy: "A. Alvarez",
    terms: "Net 30",
    lines: [
      line("CB-HDMI-2M", "HDMI Cable 2m", "Piece", 30, 0, 420),
      line("NET-SW-08", "8-Port Network Switch", "Piece", 10, 0, 3180),
    ],
  },
  {
    no: "PO-2026-0160",
    supplier: "Zenith Electric Co.",
    destination: "CV-MAIN",
    status: "Closed",
    expectedISO: "2026-11-28",
    expectedLabel: "Nov 28",
    createdAt: "Nov 18, 2026",
    requestedBy: "R. Dela Cruz",
    approvedBy: "B. Tan",
    terms: "Net 45",
    receipt: { no: "GR-2026-0088", date: "Nov 27, 2026" },
    lines: [
      line("UPS-650VA", "UPS 650VA", "Piece", 25, 25, 2990),
      line("MON-24-IPS", '24" IPS Monitor', "Piece", 5, 5, 8990),
    ],
  },
  {
    no: "PO-2026-0158",
    supplier: "Apex Computer Trading",
    destination: "MNL-MAIN",
    status: "Rejected",
    expectedISO: "2026-11-26",
    expectedLabel: "Nov 26",
    createdAt: "Nov 20, 2026",
    requestedBy: "M. Santos",
    terms: "Net 30",
    lines: [
      line("PRN-LSR-01", "Laser Printer", "Piece", 8, 0, 12450),
      line("LOG-M185", "Wireless Mouse", "Piece", 20, 0, 1490),
    ],
  },
  {
    no: "PO-2026-0155",
    supplier: "Manila Cable Supply",
    destination: "QC-MAIN",
    status: "Overdue",
    expectedISO: "2026-11-30",
    expectedLabel: "Nov 30",
    createdAt: "Nov 12, 2026",
    requestedBy: "J. Reyes",
    approvedBy: "B. Tan",
    terms: "Net 15",
    receipt: { no: "GR-2026-0086", date: "Dec 03, 2026" },
    lines: [
      line("CB-HDMI-2M", "HDMI Cable 2m", "Piece", 50, 10, 420),
      line("KBM-ERG-01", "Ergonomic Keyboard", "Piece", 10, 0, 2890),
    ],
  },
];

export const findPo = (no: string): PoDoc | undefined =>
  poDocuments.find((po) => po.no === no);

export const poOrdered = (po: PoDoc): number =>
  po.lines.reduce((sum, entry) => sum + entry.ordered, 0);

export const poReceived = (po: PoDoc): number =>
  po.lines.reduce((sum, entry) => sum + entry.received, 0);

export const poTotal = (po: PoDoc): number =>
  po.lines.reduce((sum, entry) => sum + entry.ordered * entry.unitCost, 0);

export const poOutstanding = (po: PoDoc): number => poOrdered(po) - poReceived(po);

export const poProgress = (po: PoDoc): number => {
  const ordered = poOrdered(po);
  return ordered === 0 ? 0 : Math.round((poReceived(po) / ordered) * 100);
};

export const poAmountLabel = (po: PoDoc): string => formatPHP0(poTotal(po));

/* ------------------------------------------------------------------ */
/* Timeline (SRS §8.2 lifecycle)                                       */
/* ------------------------------------------------------------------ */

export interface TimelineStep {
  title: string;
  detail?: string;
  state: "done" | "current" | "blocked" | "todo";
}

export function poTimeline(po: PoDoc): TimelineStep[] {
  const submitted = po.status !== "Draft";
  const rejected = po.status === "Rejected";
  const approved = ["Approved", "Partially Received", "Received", "Closed", "Overdue"].includes(po.status);
  const partial = po.status === "Partially Received";
  const received = ["Received", "Closed"].includes(po.status);
  const closed = po.status === "Closed";

  return [
    { title: "Created", detail: `By ${po.requestedBy} · ${po.createdAt}`, state: "done" },
    {
      title: "Submitted for approval",
      state: submitted ? "done" : "current",
    },
    {
      title: rejected ? "Rejected" : "Approved",
      detail: rejected
        ? "Returned to requester with comments"
        : approved
          ? `By ${po.approvedBy ?? "Branch manager"}`
          : "Branch manager review",
      state: rejected ? "blocked" : approved ? "done" : submitted ? "current" : "todo",
    },
    {
      title: partial ? "Partially received" : "Goods received",
      detail: partial ? `${poReceived(po)} of ${poOrdered(po)} units accepted` : undefined,
      state: received ? "done" : partial ? "current" : "todo",
    },
    { title: "Closed", state: closed ? "done" : "todo" },
  ];
}

/* ------------------------------------------------------------------ */
/* Approvals                                                          */
/* ------------------------------------------------------------------ */

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";

export interface ApprovalRequest {
  id: string;
  doc: string;
  kind: "Purchase Order" | "Transfer" | "Expense";
  subject: string;
  amountLabel: string;
  requestedBy: string;
  date: string;
  destination: string;
  status: ApprovalStatus;
  notes: string;
}

const poApproval = (no: string, requestedBy: string, date: string, status: ApprovalStatus): ApprovalRequest => {
  const po = findPo(no) as PoDoc;
  return {
    id: `po-${no.slice(-4)}`,
    doc: no,
    kind: "Purchase Order",
    subject: po.supplier,
    amountLabel: poAmountLabel(po),
    requestedBy,
    date,
    destination: `${po.destination} · ${po.destination === "MNL-MAIN" ? "Manila" : po.destination === "QC-MAIN" ? "Quezon City" : "Cavite"} warehouse`,
    status,
    notes: `${po.lines.length} line items · ${poOrdered(po)} units`,
  };
};

export const approvalRequests: ApprovalRequest[] = [
  poApproval("PO-2026-0187", "M. Santos", "Dec 6, 2026", "Pending"),
  {
    id: "trf-0063",
    doc: "TRF-2026-0063",
    kind: "Transfer",
    subject: "Inter-warehouse transfer",
    amountLabel: "120 units",
    requestedBy: "J. Reyes",
    date: "Dec 6, 2026",
    destination: "MNL-MAIN → QC-MAIN",
    status: "Pending",
    notes: "Stock rebalancing for Quezon City orders.",
  },
  {
    id: "exp-0311",
    doc: "EXP-2026-0311",
    kind: "Expense",
    subject: "Fuel & freight",
    amountLabel: "₱18,400",
    requestedBy: "L. Cruz",
    date: "Dec 4, 2026",
    destination: "CV-MAIN · Cavite branch",
    status: "Pending",
    notes: "Delivery fuel and toll for the Cavite run.",
  },
  poApproval("PO-2026-0182", "A. Alvarez", "Dec 3, 2026", "Approved"),
  {
    id: "trf-0062",
    doc: "TRF-2026-0062",
    kind: "Transfer",
    subject: "Inter-warehouse transfer",
    amountLabel: "40 units",
    requestedBy: "L. Cruz",
    date: "Dec 2, 2026",
    destination: "CV-MAIN → MNL-MAIN",
    status: "Approved",
    notes: "Return of unused units.",
  },
  {
    id: "exp-0310",
    doc: "EXP-2026-0310",
    kind: "Expense",
    subject: "Office supplies",
    amountLabel: "₱6,250",
    requestedBy: "G. Uy",
    date: "Dec 1, 2026",
    destination: "MNL-MAIN · Manila branch",
    status: "Rejected",
    notes: "Missing official receipt attachment.",
  },
];
