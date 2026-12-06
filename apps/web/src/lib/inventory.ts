/**
 * Inventory demo records: stock balances, movement history, transfers and
 * stock-count sessions. Shapes follow the SRS data dictionary (§9.2):
 * balances are a projection; movements are the ledger.
 */

export type StockStatus = "In Stock" | "Low Stock" | "Out of Stock";

export interface StockRow {
  id: string;
  sku: string;
  product: string;
  warehouse: string;
  onHand: number;
  reserved: number;
  available: number;
  reorder: number;
  unitCost: number;
}

const stock = (
  sku: string,
  product: string,
  warehouse: string,
  onHand: number,
  reserved: number,
  unitCost: number,
  reorder = 10
): StockRow => ({
  id: `${sku}-${warehouse.replace("-MAIN", "")}`,
  sku,
  product,
  warehouse,
  onHand,
  reserved,
  available: onHand - reserved,
  reorder,
  unitCost,
});

export const stockRows: StockRow[] = [
  stock("LOG-M185", "Wireless Mouse", "MNL-MAIN", 60, 12, 1490),
  stock("LOG-M185", "Wireless Mouse", "QC-MAIN", 25, 4, 1490),
  stock("KB-USB-001", "USB Keyboard", "MNL-MAIN", 50, 8, 1260),
  stock("CB-HDMI-2M", "HDMI Cable 2m", "CV-MAIN", 120, 0, 420),
  stock("MON-24-IPS", '24" IPS Monitor', "MNL-MAIN", 12, 6, 8990, 8),
  stock("PRN-LSR-01", "Laser Printer", "QC-MAIN", 4, 2, 12450, 6),
  stock("UPS-650VA", "UPS 650VA", "CV-MAIN", 0, 0, 2990, 5),
  stock("NET-SW-08", "8-Port Network Switch", "MNL-MAIN", 22, 3, 3180, 10),
];

export const findStock = (id: string): StockRow | undefined =>
  stockRows.find((entry) => entry.id === id);

export const stockStatus = (entry: StockRow): StockStatus =>
  entry.onHand === 0 ? "Out of Stock" : entry.onHand <= entry.reorder ? "Low Stock" : "In Stock";

/* ------------------------------------------------------------------ */
/* Movement ledger                                                    */
/* ------------------------------------------------------------------ */

export interface Movement {
  id: string;
  date: string;
  type: "Opening" | "Receipt" | "Dispatch" | "Transfer" | "Adjustment";
  reference: string;
  delta: number;
  balance: number;
  actor: string;
}

const DELTAS: { type: Movement["type"]; reference: string; delta: number; date: string; actor: string }[] = [
  { type: "Receipt", reference: "GR-2026-0091", delta: 15, date: "Dec 02", actor: "J. Reyes" },
  { type: "Dispatch", reference: "SO-2026-0209", delta: -30, date: "Dec 04", actor: "K. Tan" },
  { type: "Adjustment", reference: "ADJ-2026-0018", delta: -5, date: "Dec 05", actor: "R. Dela Cruz" },
];

/**
 * Deterministic ledger for a stock row: the opening balance is derived so
 * that the running balance ends exactly at the recorded on-hand quantity.
 */
export function movementsFor(entry: StockRow): Movement[] {
  const net = DELTAS.reduce((sum, item) => sum + item.delta, 0);
  const opening = entry.onHand - net;
  let balance = opening;
  return [
    { id: `${entry.id}-0`, type: "Opening", reference: "OPEN-2026", delta: opening, balance, date: "Nov 01", actor: "System" },
    ...DELTAS.map((item, index) => {
      balance += item.delta;
      return { id: `${entry.id}-${index + 1}`, ...item, balance };
    }),
  ];
}

/* ------------------------------------------------------------------ */
/* Warehouse transfers (SRS §8.2)                                     */
/* ------------------------------------------------------------------ */

export type TransferStatus =
  | "Draft"
  | "Submitted"
  | "Approved"
  | "In Transit"
  | "Partially Received"
  | "Received"
  | "Cancelled"
  | "Disputed";

export interface TransferLine {
  sku: string;
  name: string;
  requested: number;
  dispatched: number;
  received: number;
}

export interface TransferDoc {
  no: string;
  from: string;
  to: string;
  status: TransferStatus;
  requestedBy: string;
  date: string;
  reason: string;
  lines: TransferLine[];
}

const transferLine = (sku: string, name: string, requested: number, dispatched: number, received: number): TransferLine => ({
  sku,
  name,
  requested,
  dispatched,
  received,
});

export const transferDocs: TransferDoc[] = [
  {
    no: "TRF-2026-0063",
    from: "MNL-MAIN",
    to: "QC-MAIN",
    status: "In Transit",
    requestedBy: "J. Reyes",
    date: "Dec 05, 2026",
    reason: "Stock rebalancing for Quezon City orders.",
    lines: [transferLine("LOG-M185", "Wireless Mouse", 60, 60, 0), transferLine("KB-USB-001", "USB Keyboard", 60, 60, 0)],
  },
  {
    no: "TRF-2026-0062",
    from: "CV-MAIN",
    to: "MNL-MAIN",
    status: "Submitted",
    requestedBy: "L. Cruz",
    date: "Dec 04, 2026",
    reason: "Return of unused units.",
    lines: [transferLine("UPS-650VA", "UPS 650VA", 20, 0, 0), transferLine("HUB-USB-C4", "USB-C Hub 4-in-1", 20, 0, 0)],
  },
  {
    no: "TRF-2026-0061",
    from: "QC-MAIN",
    to: "CV-MAIN",
    status: "Received",
    requestedBy: "R. Dela Cruz",
    date: "Dec 02, 2026",
    reason: "Cavite branch display units.",
    lines: [transferLine("MON-24-IPS", '24" IPS Monitor', 10, 10, 10), transferLine("NET-SW-08", "8-Port Network Switch", 8, 8, 8)],
  },
  {
    no: "TRF-2026-0060",
    from: "MNL-MAIN",
    to: "CV-MAIN",
    status: "Approved",
    requestedBy: "K. Tan",
    date: "Dec 01, 2026",
    reason: "Replenish Cavite cable stock.",
    lines: [transferLine("CB-HDMI-2M", "HDMI Cable 2m", 25, 0, 0)],
  },
  {
    no: "TRF-2026-0059",
    from: "QC-MAIN",
    to: "MNL-MAIN",
    status: "Disputed",
    requestedBy: "A. Alvarez",
    date: "Nov 28, 2026",
    reason: "Ergonomic keyboard reallocation.",
    lines: [transferLine("KBM-ERG-01", "Ergonomic Keyboard", 10, 10, 8)],
  },
];

export const findTransfer = (no: string): TransferDoc | undefined =>
  transferDocs.find((entry) => entry.no === no);

export const transferUnits = (doc: TransferDoc): number =>
  doc.lines.reduce((sum, entry) => sum + entry.requested, 0);

/* ------------------------------------------------------------------ */
/* Stock counts (SRS §6.5)                                            */
/* ------------------------------------------------------------------ */

export type CountStatus = "Draft" | "Counting" | "Submitted" | "Under Review" | "Approved" | "Posted" | "Cancelled";

export interface CountLine {
  sku: string;
  name: string;
  system: number;
  counted: number | null;
}

export interface CountDoc {
  no: string;
  warehouse: string;
  type: "Full count" | "Cycle count" | "Spot check";
  status: CountStatus;
  countedBy: string;
  date: string;
  blind: boolean;
  lines: CountLine[];
}

export const countDocs: CountDoc[] = [
  {
    no: "CNT-2026-0041",
    warehouse: "MNL-MAIN",
    type: "Full count",
    status: "Under Review",
    countedBy: "J. Reyes",
    date: "Dec 05, 2026",
    blind: true,
    lines: [
      { sku: "LOG-M185", name: "Wireless Mouse", system: 60, counted: 58 },
      { sku: "KB-USB-001", name: "USB Keyboard", system: 50, counted: 50 },
      { sku: "MON-24-IPS", name: '24" IPS Monitor', system: 12, counted: 11 },
      { sku: "NET-SW-08", name: "8-Port Network Switch", system: 22, counted: 22 },
    ],
  },
  {
    no: "CNT-2026-0040",
    warehouse: "QC-MAIN",
    type: "Cycle count",
    status: "Posted",
    countedBy: "R. Dela Cruz",
    date: "Dec 03, 2026",
    blind: false,
    lines: [
      { sku: "LOG-M185", name: "Wireless Mouse", system: 25, counted: 25 },
      { sku: "PRN-LSR-01", name: "Laser Printer", system: 4, counted: 4 },
    ],
  },
  {
    no: "CNT-2026-0039",
    warehouse: "CV-MAIN",
    type: "Full count",
    status: "Approved",
    countedBy: "L. Cruz",
    date: "Dec 01, 2026",
    blind: true,
    lines: [
      { sku: "CB-HDMI-2M", name: "HDMI Cable 2m", system: 120, counted: 122 },
      { sku: "UPS-650VA", name: "UPS 650VA", system: 0, counted: 0 },
    ],
  },
  {
    no: "CNT-2026-0038",
    warehouse: "MNL-MAIN",
    type: "Spot check",
    status: "Counting",
    countedBy: "K. Tan",
    date: "Dec 05, 2026",
    blind: true,
    lines: [
      { sku: "LOG-M185", name: "Wireless Mouse", system: 60, counted: null },
      { sku: "NET-SW-08", name: "8-Port Network Switch", system: 22, counted: null },
    ],
  },
];

export const findCount = (no: string): CountDoc | undefined =>
  countDocs.find((entry) => entry.no === no);

export const countVariance = (doc: CountDoc): number =>
  doc.lines.reduce((sum, entry) => sum + (entry.counted === null ? 0 : entry.counted - entry.system), 0);
