/**
 * Synthetic sample data for the dashboard UI (SRS: all demo data must be
 * synthetic and clearly identified as sample data). Purchase orders and
 * approvals are derived from the shared documents in `documents.ts` so the
 * same document shows the same figures everywhere. Replace with API calls
 * once the NestJS backend is connected. Money values are whole pesos here;
 * the production schema stores decimal/centavo-precise values.
 */

import {
  approvalRequests,
  poDocuments,
  poOrdered,
  poReceived,
  poTotal,
  type PoStatus,
} from "./documents";
import { stockRows, stockStatus } from "./inventory";

export type { PoStatus } from "./documents";

const openPurchaseOrders = poDocuments.filter((po) =>
  ["Submitted", "Approved", "Partially Received", "Overdue"].includes(po.status)
).length;
const lowStockItems = stockRows.filter((entry) => stockStatus(entry) !== "In Stock").length;

export type Tone = "orange" | "purple" | "blue" | "green" | "gray";

export interface Kpi {
  id: string;
  title: string;
  value: number;
  isCurrency: boolean;
  delta: { dir: "up" | "down"; text: string; good: boolean };
  vs: string;
  tone: Exclude<Tone, "green" | "gray">;
  trend: number[];
  reportHref: string;
}

export const kpis: Kpi[] = [
  {
    id: "sales-today",
    title: "Sales — Today",
    value: 184320,
    isCurrency: true,
    delta: { dir: "up", text: "+12.4%", good: true },
    vs: "vs yesterday",
    tone: "orange",
    trend: [96, 132, 78, 140, 114, 149, 184],
    reportHref: "/reports/sales",
  },
  {
    id: "open-po",
    title: "Open Purchase Orders",
    value: openPurchaseOrders,
    isCurrency: false,
    delta: { dir: "down", text: "−3", good: true },
    vs: "vs yesterday",
    tone: "purple",
    trend: [19, 17, 20, 18, 21, 19, 16],
    reportHref: "/purchase-orders",
  },
  {
    id: "low-stock",
    title: "Low Stock Items",
    value: lowStockItems,
    isCurrency: false,
    delta: { dir: "up", text: "+2", good: false },
    vs: "vs yesterday",
    tone: "blue",
    trend: [4, 4, 5, 5, 6, 7, 9],
    reportHref: "/reports/inventory",
  },
];

export const salesMtd = {
  month: "December 2026",
  targetDaily: 150_000,
  /** ±band around target counts as "On Track" */
  band: 5_000,
  scaleMax: 200_000,
  days: [
    { label: "Dec 1", value: 164_000 },
    { label: "Dec 2", value: 132_000 },
    { label: "Dec 3", value: 158_000 },
    { label: "Dec 4", value: 171_000 },
    { label: "Dec 5", value: 149_000 },
    { label: "Dec 6", value: 184_320 },
  ],
  todayIndex: 5,
  mtdTotal: 958_450,
  mtdDeltaPct: 8.2,
  targetAchievedPct: 24,
  remaining: { from: "Dec 7", to: "Dec 31", amountToTarget: 3_041_550, monthTarget: 4_000_000 },
};

export interface TopProduct {
  name: string;
  sku: string;
  revenue: number;
  units: number;
  tone: Tone;
}

export const topProducts: TopProduct[] = [
  { name: "Wireless Mouse", sku: "LOG-M185", revenue: 142_860, units: 482, tone: "orange" },
  { name: "HDMI Cable 2m", sku: "CB-HDMI-2M", revenue: 118_420, units: 396, tone: "purple" },
  { name: "USB Keyboard", sku: "KB-USB-001", revenue: 96_240, units: 244, tone: "blue" },
  { name: "Laptop Stand", sku: "STAND-AL-01", revenue: 64_120, units: 118, tone: "green" },
];

export const topProductsStats = { revenue: 421_640, units: 1_240, returnRate: "3.1%" };

export interface PurchaseOrder {
  no: string;
  supplier: string;
  initials: string;
  tone: Tone;
  dest: string;
  received: number;
  ordered: number;
  amount: number;
  status: PoStatus;
  expected: string;
  expectedISO: string;
}

const TONES: Tone[] = ["orange", "purple", "blue", "green", "gray"];

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter((word) => /^[A-Za-z]/.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");

export const purchaseOrders: PurchaseOrder[] = poDocuments.map((po, index) => ({
  no: po.no,
  supplier: po.supplier,
  initials: initialsOf(po.supplier),
  tone: TONES[index % TONES.length],
  dest: po.destination,
  received: poReceived(po),
  ordered: poOrdered(po),
  amount: poTotal(po),
  status: po.status,
  expected: po.expectedLabel,
  expectedISO: po.expectedISO,
}));

export interface Approval {
  id: string;
  doc: string;
  kind: "Purchase Order" | "Transfer" | "Expense";
  desc: string;
  amountLabel: string;
  initials: string;
  tone: Tone;
  requestedBy: string;
  date: string;
  destination: string;
}

export const approvalsSeed: Approval[] = approvalRequests
  .filter((entry) => entry.status === "Pending")
  .map((entry, index) => ({
    id: entry.id,
    doc: entry.doc,
    kind: entry.kind,
    desc: `${entry.subject} · ${entry.destination.split(" · ")[0]}`,
    amountLabel: entry.amountLabel,
    initials: initialsOf(entry.requestedBy),
    tone: (["orange", "blue", "green"] as Tone[])[index % 3],
    requestedBy: entry.requestedBy,
    date: entry.date,
    destination: entry.destination,
  }));

export interface WarehouseOption {
  code: string;
  branch: string;
}

export const warehouses: WarehouseOption[] = [
  { code: "MNL-MAIN", branch: "Manila" },
  { code: "QC-MAIN", branch: "Quezon City" },
  { code: "CV-MAIN", branch: "Cavite" },
];
