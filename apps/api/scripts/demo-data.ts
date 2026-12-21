/**
 * Additive demo-data generator for the public portfolio demo.
 *
 * Default mode is a DRY RUN: it never writes and prints exactly what an apply
 * would create. Nothing is written without BOTH --confirm and --apply (plus
 * typing "backup-taken" first).
 *
 * Idempotency: a CompanySetting marker (demo.data.version) is written after
 * every flow. A second apply is refused unless --allow-rerun is passed.
 *
 * Resuming after a failure: every step is safe to retry. Masters use
 * deterministic DEMO codes (createMany + skipDuplicates), documents are found
 * by their stable "Demo data #N" note or idempotency key, and each flow
 * continues from the status it is already in (submit only a Draft, approve
 * only a Submitted order, receive/dispatch/pay only with the same idempotency
 * key, ...). So `--allow-rerun` after a partial run only adds what is missing:
 * nothing is duplicated and no non-demo row is ever read for writing or
 * changed. The marker is written last; a run that dies leaves the documents it
 * already created (valid real-flow documents) and the next --allow-rerun run
 * finishes the rest.
 *
 * Latency: the script's Prisma client is created with generous interactive
 * transaction options (see TX_OPTIONS) and its own transactions pass them
 * explicitly, so a remote database with hundreds of milliseconds per round
 * trip does not hit the 5 s default transaction timeout. The production API's
 * timeouts are untouched.
 *
 * The script NEVER deletes, truncates or updates existing rows, and never
 * touches users, roles, passwords or settings (other than its own marker).
 *
 * Usage (from apps/api):
 *   npm run demo:data -- --confirm                            dry run
 *   npm run demo:data -- --confirm --apply                    apply
 *   npm run demo:data -- --confirm --apply --allow-rerun      resume / apply again
 *   npm run demo:data -- --confirm --apply --top-up           top up stock and sales
 *     (same prompts; runs on top of an applied demo without --allow-rerun,
 *      finds its work by stable notes/keys and adds nothing twice)
 */
import "dotenv/config";
import readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { AuditService } from "../src/audit/audit.service";
import { BranchScopeService } from "../src/common/common.module";
import type { PrismaService } from "../src/prisma/prisma.service";
import { PurchasingService } from "../src/purchasing/purchasing.service";
import { SalesService } from "../src/sales/sales.service";
import { FinanceService } from "../src/finance/finance.service";
import { InventoryService } from "../src/inventory/inventory.service";
import { TransfersService } from "../src/stock/transfers.service";
import { CountsService } from "../src/stock/counts.service";
import { QuotationsService } from "../src/quotations/quotations.service";
import type { AuthUser } from "../src/common/auth-user";
import { resolveDatabaseUrl } from "./credentials";
import { databaseName, describeTarget } from "./backup-lib";

export const DEMO_MARKER_KEY = "demo.data.version";
export const DEMO_VERSION = 1;
export const DEMO_TAG = "Demo data";
/** Stable note prefix of the documents created by --top-up. */
export const TOPUP_TAG = `${DEMO_TAG} top-up`;
const SEED = 20261221;

/**
 * Interactive transaction limits for the demo script only: a high-latency
 * remote database needs far more than Prisma's 2 s maxWait / 5 s timeout.
 * maxWait = how long to wait for a connection, timeout = how long the
 * transaction may run.
 */
export const TX_OPTIONS = { maxWait: 60_000, timeout: 300_000 } as const;

const PAYMENT_METHODS = ["Cash", "Bank transfer", "Check", "GCash"] as const;

export const TARGETS = {
  categories: 7,
  products: 30,
  suppliers: 12,
  customers: 20,
  purchaseOrders: 32,
  salesOrders: 55,
  transfers: 8,
  stockCounts: 3,
  adjustments: 4,
} as const;
export type DemoTargets = { [K in keyof typeof TARGETS]: number };

function targetsWith(override?: Partial<DemoTargets>): DemoTargets {
  return { ...TARGETS, ...override };
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Rng {
  constructor(private readonly next: () => number) {}
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)];
  }
}

/** A business-day date `daysAgo` in the past (never a weekend). */
function businessDay(daysAgo: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() - 1);
  return date;
}

const iso = (date: Date): string => date.toISOString();
const note = (index: number): string => `${DEMO_TAG} #${index}`;

const CATEGORY_NAMES = ["Computer Accessories", "Cables", "Office Accessories", "Displays", "Printers", "Networking", "Power"];
const UNIT_CODES = ["PC", "BOX", "SET", "KG", "M"];

const PRODUCT_DEFS: [name: string, category: string, cost: number, price: number][] = [
  ["Wireless Keyboard Combo", "Computer Accessories", 950, 1490],
  ["Wired Mouse", "Computer Accessories", 320, 549],
  ["Laptop Docking Station", "Computer Accessories", 4200, 5990],
  ["USB-C Hub 7-in-1", "Computer Accessories", 1150, 1790],
  ["Webcam 1080p", "Computer Accessories", 1400, 2190],
  ["HDMI Cable 2m (2-pack)", "Cables", 210, 349],
  ["CAT6 Ethernet Cable 5m", "Cables", 380, 649],
  ["USB-C Charging Cable 1m", "Cables", 240, 399],
  ["Power Strip 6-outlet", "Cables", 450, 749],
  ["Ergonomic Chair Mat", "Office Accessories", 680, 1090],
  ["Desk Lamp LED", "Office Accessories", 540, 890],
  ["Notebook A5 (10-pack)", "Office Accessories", 180, 299],
  ["Ballpoint Pens (box of 12)", "Office Accessories", 150, 249],
  ["Monitor Riser Stand", "Office Accessories", 720, 1190],
  ['27" IPS Monitor FHD', "Displays", 7200, 9990],
  ['24" IPS Monitor FHD', "Displays", 5400, 7490],
  ['Portable Monitor 15.6"', "Displays", 6800, 9490],
  ["Monitor Arm Single", "Displays", 1100, 1790],
  ["Laser Printer Monochrome", "Printers", 5800, 7990],
  ["Ink Tank Color Printer", "Printers", 6400, 8990],
  ["Label Printer", "Printers", 3900, 5490],
  ["Toner Cartridge TN-760", "Printers", 1600, 2290],
  ["Wi-Fi 6 Router", "Networking", 2100, 2990],
  ["Gigabit Switch 8-port", "Networking", 950, 1490],
  ["Mesh Wi-Fi System (3-pack)", "Networking", 5200, 7490],
  ["UPS 1200VA", "Power", 3300, 4690],
  ["Surge Protector 4-outlet", "Power", 420, 699],
  ["Laptop Power Adapter 65W", "Power", 780, 1290],
];

const SUPPLIER_NAMES = [
  "Cebu Office Supply House",
  "Davao Tech Trading",
  "Iloilo Paper & Print Co.",
  "Bacolod Systems Inc.",
  "Cagayan de Oro Gadgets",
  "Baguio PC Hub",
  "Tacloban Office Depot",
];

const CUSTOMER_NAMES = [
  "Marites Sari-Sari Store",
  "Juan Dela Cruz Retail",
  "Rosa Minimart",
  "Angel's Hardware",
  "Pedro's Computer Shop",
  "Maria Clara School Supplies",
  "Jose Rizal Bookstore",
  "Luzviminda General Merchandise",
  "Carlo's Gadget Corner",
  "Mang Tomas Hardware Trading",
  "Kuya Ed's Office Supplies",
  "Babylyn Pharmacy",
  "Ramon's Auto Supply",
];

export interface DemoCounts {
  categories: number;
  units: number;
  products: number;
  suppliers: number;
  customers: number;
  purchaseOrders: number;
  goodsReceipts: number;
  salesOrders: number;
  dispatches: number;
  invoices: number;
  payments: number;
  transfers: number;
  stockCounts: number;
  adjustments: number;
  quotations: number;
}

export interface DemoDataResult {
  dryRun: boolean;
  companyId: string;
  alreadyApplied: boolean;
  counts: DemoCounts;
  problems: string[];
  notes: string[];
}

interface ActorRefs {
  purchaser: AuthUser;
  approver: AuthUser;
  receiver: AuthUser;
  seller: AuthUser;
  dispatcher: AuthUser;
  cashier: AuthUser;
  stockUser: AuthUser;
  forBranch: (warehouse: WarehouseRef) => ActorRefs;
}

interface WarehouseRef {
  id: string;
  branchId: string;
  branchCode: string;
  code: string;
}

const emptyCounts = (): DemoCounts => ({
  categories: 0, units: 0, products: 0, suppliers: 0, customers: 0,
  purchaseOrders: 0, goodsReceipts: 0, salesOrders: 0, dispatches: 0,
  invoices: 0, payments: 0, transfers: 0, stockCounts: 0, adjustments: 0,
  quotations: 0,
});

/** Progress with elapsed time and a simple ETA after the first few items. */
class Progress {
  private readonly started = Date.now();
  private label = "";
  private done = 0;
  private total = 0;
  start(label: string, total: number): void {
    this.label = label;
    this.total = total;
    this.done = 0;
  }
  tick(n = 1): void {
    this.done += n;
    if (this.done % 5 !== 0 && this.done !== this.total) return;
    const elapsed = (Date.now() - this.started) / 1000;
    const eta = this.done >= 3 ? ` · ~${Math.round((elapsed / this.done) * (this.total - this.done))}s left` : "";
    console.log(`[${elapsed.toFixed(1)}s] ${this.label} ${this.done}/${this.total}${eta}`);
  }
}

/* ------------------------------------------------------------------ */
/* Inspection                                                          */
/* ------------------------------------------------------------------ */

async function loadActors(prisma: PrismaService, companyId: string): Promise<ActorRefs | { missing: string[] }> {
  const users = await prisma.user.findMany({
    where: { companyId, status: "Active" },
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      branchAccess: { select: { branchId: true } },
    },
    orderBy: { email: "asc" },
  });
  const authOf = (user: (typeof users)[number]): AuthUser => ({
    id: user.id,
    email: user.email,
    companyId: user.companyId,
    sessionId: "",
    roles: user.roles.map((entry) => entry.role.name),
    permissions: [...new Set(user.roles.flatMap((entry) => entry.role.permissions.map((rp) => rp.permission.code)))],
    branchIds: user.branchAccess.map((entry) => entry.branchId),
  });
  const withPermission = (permission: string) =>
    users.filter((user) => user.roles.some((r) => r.role.permissions.some((p) => p.permission.code === permission)));

  const purchaser = withPermission("purchase_order.create")[0];
  const approver = users.find(
    (user) => purchaser && user.id !== purchaser.id && user.roles.some((r) => r.role.permissions.some((p) => p.permission.code === "purchase_order.approve"))
  );
  const receiver = withPermission("goods_receipt.post")[0];
  const seller = withPermission("sales_order.create")[0];
  const dispatcher = withPermission("sales_order.dispatch")[0];
  const cashier = withPermission("payment.record")[0];
  const stockUser = withPermission("inventory.adjust")[0];

  const missing: string[] = [];
  if (!purchaser) missing.push("no active user with purchase_order.create");
  if (!approver) missing.push("no active approver (purchase_order.approve) different from the purchaser");
  if (!receiver) missing.push("no active user with goods_receipt.post");
  if (!seller) missing.push("no active user with sales_order.create");
  if (!dispatcher) missing.push("no active user with sales_order.dispatch");
  if (!cashier) missing.push("no active user with payment.record");
  if (!stockUser) missing.push("no active user with inventory.adjust");
  if (!purchaser || !approver || !receiver || !seller || !dispatcher || !cashier || !stockUser) return { missing };

  // Each flow uses an actor who is assigned to that flow's branch, falling
  // back to the global pick (the API would refuse a branch outside the scope).
  const forBranch = (ref: WarehouseRef): ActorRefs => {
    const pick = (permission: string, fallback: AuthUser, excludeId?: string): AuthUser => {
      const found = users.find(
        (user) =>
          user.id !== excludeId &&
          user.branchAccess.some((entry) => entry.branchId === ref.branchId) &&
          user.roles.some((r) => r.role.permissions.some((p) => p.permission.code === permission))
      );
      return found ? authOf(found) : fallback;
    };
    const purchaserHere = pick("purchase_order.create", authOf(purchaser));
    return {
      purchaser: purchaserHere,
      approver: pick("purchase_order.approve", authOf(approver), purchaserHere.id),
      receiver: pick("goods_receipt.post", authOf(receiver)),
      seller: pick("sales_order.create", authOf(seller)),
      dispatcher: pick("sales_order.dispatch", authOf(dispatcher)),
      cashier: pick("payment.record", authOf(cashier)),
      stockUser: pick("inventory.adjust", authOf(stockUser)),
      forBranch: () => {
        throw new Error("nested forBranch");
      },
    };
  };

  return {
    purchaser: authOf(purchaser),
    approver: authOf(approver),
    receiver: authOf(receiver),
    seller: authOf(seller),
    dispatcher: authOf(dispatcher),
    cashier: authOf(cashier),
    stockUser: authOf(stockUser),
    forBranch,
  };
}

interface Inspection {
  companyId: string;
  warehouses: WarehouseRef[];
  branchCount: number;
  productCount: number;
  supplierCount: number;
  customerCount: number;
  categoryCount: number;
  unitCount: number;
  marker: unknown;
  demoTaggedPOs: number;
  problems: string[];
}

async function inspect(prisma: PrismaService): Promise<Inspection> {
  const company = await prisma.company.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
  const base: Inspection = {
    companyId: company?.id ?? "",
    warehouses: [],
    branchCount: 0,
    productCount: 0,
    supplierCount: 0,
    customerCount: 0,
    categoryCount: 0,
    unitCount: 0,
    marker: null,
    demoTaggedPOs: 0,
    problems: company ? [] : ["no company found in this database"],
  };
  if (!company) return base;
  const companyId = company.id;
  const branches = await prisma.branch.findMany({
    where: { companyId },
    include: { warehouses: { where: { status: "Active" }, select: { id: true, code: true }, orderBy: { code: "asc" } } },
    orderBy: { code: "asc" },
  });
  const [productCount, supplierCount, customerCount, categoryCount, unitCount, marker, demoTaggedPOs] = await Promise.all([
    prisma.product.count({ where: { companyId } }),
    prisma.supplier.count({ where: { companyId } }),
    prisma.customer.count({ where: { companyId } }),
    prisma.category.count({ where: { companyId } }),
    prisma.unitOfMeasure.count({ where: { companyId } }),
    prisma.companySetting.findUnique({ where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } } }),
    prisma.purchaseOrder.count({ where: { companyId, notes: { contains: DEMO_TAG } } }),
  ]);
  return {
    ...base,
    warehouses: branches.flatMap((b) => b.warehouses.map((w) => ({ id: w.id, branchId: b.id, branchCode: b.code, code: w.code }))),
    branchCount: branches.length,
    productCount,
    supplierCount,
    customerCount,
    categoryCount,
    unitCount,
    marker: marker?.value ?? null,
    demoTaggedPOs,
  };
}

/* ------------------------------------------------------------------ */
/* Masters (four small transactions; existing rows are never modified) */
/* ------------------------------------------------------------------ */

async function ensureMasters(prisma: PrismaService, companyId: string, plan: DemoCounts): Promise<DemoCounts> {
  const created = emptyCounts();

  await prisma.$transaction(async (tx) => {
    const existingCategories = new Set((await tx.category.findMany({ where: { companyId }, select: { name: true } })).map((c) => c.name));
    const missingCategories = CATEGORY_NAMES.filter((name) => !existingCategories.has(name)).slice(0, plan.categories);
    if (missingCategories.length > 0) {
      const result = await tx.category.createMany({ data: missingCategories.map((name) => ({ companyId, name })), skipDuplicates: true });
      created.categories = result.count;
    }
    const existingUnits = new Set((await tx.unitOfMeasure.findMany({ where: { companyId }, select: { code: true } })).map((u) => u.code));
    const missingUnits = UNIT_CODES.filter((code) => !existingUnits.has(code)).slice(0, plan.units);
    if (missingUnits.length > 0) {
      const result = await tx.unitOfMeasure.createMany({
        data: missingUnits.map((code) => ({ companyId, code, name: code, precision: 0 })),
        skipDuplicates: true,
      });
      created.units = result.count;
    }
  }, TX_OPTIONS);

  await prisma.$transaction(async (tx) => {
    const categories = await tx.category.findMany({ where: { companyId }, select: { id: true, name: true } });
    const categoryId = new Map(categories.map((c) => [c.name, c.id]));
    const pc = await tx.unitOfMeasure.findFirst({ where: { companyId, code: "PC" }, select: { id: true } });
    const existingSkus = new Set((await tx.product.findMany({ where: { companyId }, select: { sku: true } })).map((p) => p.sku));
    const data = PRODUCT_DEFS.map(([name, category, cost, price], index) => ({
      companyId,
      sku: `DEMO-SKU-${String(index + 1).padStart(2, "0")}`,
      name,
      categoryId: categoryId.get(category),
      uomId: pc?.id,
      sellingPrice: price,
      purchaseCost: cost,
      reorderLevel: 10,
      status: "Active",
    }))
      .filter((entry) => !existingSkus.has(entry.sku))
      .slice(0, plan.products);
    if (data.length > 0) created.products = (await tx.product.createMany({ data, skipDuplicates: true })).count;
  }, TX_OPTIONS);

  await prisma.$transaction(async (tx) => {
    const existing = new Set((await tx.supplier.findMany({ where: { companyId }, select: { code: true } })).map((s) => s.code));
    const data = SUPPLIER_NAMES.map((name, index) => ({
      companyId,
      code: `DEMO-SUP-${String(index + 1).padStart(2, "0")}`,
      name,
      terms: "Net 30",
      status: "Active",
    }))
      .filter((entry) => !existing.has(entry.code))
      .slice(0, plan.suppliers);
    if (data.length > 0) created.suppliers = (await tx.supplier.createMany({ data, skipDuplicates: true })).count;
  }, TX_OPTIONS);

  await prisma.$transaction(async (tx) => {
    const existing = new Set((await tx.customer.findMany({ where: { companyId }, select: { code: true } })).map((c) => c.code));
    const data = CUSTOMER_NAMES.map((name, index) => ({
      companyId,
      code: `DEMO-CUS-${String(index + 1).padStart(2, "0")}`,
      name,
      status: "Active",
    }))
      .filter((entry) => !existing.has(entry.code))
      .slice(0, plan.customers);
    if (data.length > 0) created.customers = (await tx.customer.createMany({ data, skipDuplicates: true })).count;
  }, TX_OPTIONS);

  return created;
}

/* ------------------------------------------------------------------ */
/* Document flows through the application's own services               */
/* ------------------------------------------------------------------ */

interface FlowDeps {
  purchasing: PurchasingService;
  sales: SalesService;
  finance: FinanceService;
  inventory: InventoryService;
  transfers: TransfersService;
  counts: CountsService;
  quotations: QuotationsService;
}

interface FlowRefs {
  productIds: string[];
  supplierIds: string[];
  customerIds: string[];
  warehouses: WarehouseRef[];
}

type PoTarget = "draft" | "submitted" | "approved" | "partial" | "received";
type SoTarget = "draft" | "confirmed" | "partial" | "fulfilled" | "cancelled";

function poTargetList(total: number): PoTarget[] {
  const pattern: PoTarget[] = ["received", "received", "partial", "partial", "approved", "approved", "submitted", "draft"];
  return Array.from({ length: total }, (_, index) => pattern[index % pattern.length]);
}

function soTargetList(total: number): SoTarget[] {
  const pattern: SoTarget[] = ["fulfilled", "fulfilled", "fulfilled", "draft", "confirmed", "partial", "fulfilled", "confirmed", "draft", "cancelled"];
  return Array.from({ length: total }, (_, index) => pattern[index % pattern.length]);
}

async function runFlows(
  prisma: PrismaService,
  deps: FlowDeps,
  actors: ActorRefs,
  refs: FlowRefs,
  rng: Rng,
  counts: DemoCounts,
  targets: DemoTargets
): Promise<void> {
  const { productIds: products, supplierIds: suppliers, customerIds: customers, warehouses } = refs;
  if (products.length === 0 || suppliers.length === 0 || customers.length === 0 || warehouses.length < 2) {
    throw new Error("Not enough products, suppliers, customers or warehouses to generate documents");
  }
  const pickProduct = (): string => rng.pick(products);
  const pickWarehouse = (): WarehouseRef => rng.pick(warehouses);
  const progress = new Progress();
  let step = "starting";

  try {
    /* ---------------- Purchase orders ---------------- */
    const poTargets = poTargetList(targets.purchaseOrders);
    progress.start("Purchase orders", poTargets.length);
    for (let i = 0; i < poTargets.length; i++) {
      const target = poTargets[i];
      step = `purchase order ${i + 1}/${poTargets.length}`;
      const warehouse = pickWarehouse();
      const lineMap = new Map<string, number>();
      // Never ask for more distinct products than exist (a small DB has few).
      const lineCount = Math.min(rng.int(1, 3), products.length);
      while (lineMap.size < lineCount) lineMap.set(pickProduct(), rng.int(10, 60));
      const supplierId = rng.pick(suppliers);
      const expectedDate = iso(businessDay(rng.int(3, 89)));
      const unitCosts = [...lineMap.keys()].map(() => rng.int(100, 900));
      const a = actors.forBranch(warehouse);

      let po = await prisma.purchaseOrder.findFirst({ where: { companyId: await companyOf(prisma), notes: note(i + 1) }, include: { items: true } });
      if (!po) {
        const created = await deps.purchasing.create(
          {
            supplierId,
            warehouseId: warehouse.id,
            expectedDate,
            terms: "Net 30",
            notes: note(i + 1),
            lines: [...lineMap.entries()].map(([productId, quantity], index) => ({ productId, quantity, unitCost: unitCosts[index] })),
          },
          a.purchaser
        );
        counts.purchaseOrders += 1;
        po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
      }
      if (target === "draft") {
        progress.tick();
        continue;
      }
      if (po.status === "Draft") {
        await deps.purchasing.submit(po.id, a.purchaser);
        po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { items: true } });
      }
      if (target === "submitted") {
        progress.tick();
        continue;
      }
      if (po.status === "Submitted") {
        await deps.purchasing.approve(po.id, a.approver);
        po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { items: true } });
      }
      if (target === "approved") {
        progress.tick();
        continue;
      }
      if (["Approved", "Partially Received", "Overdue"].includes(po.status)) {
        const lines = po.items.map((item, index) => {
          if (target === "partial") {
            const outstanding = item.quantityOrdered - item.quantityReceived;
            const received = Math.max(1, Math.floor(outstanding / 2));
            return { poItemId: item.id, received, accepted: received, rejected: 0, damaged: 0 };
          }
          const outstanding = item.quantityOrdered - item.quantityReceived;
          const damaged = index === 0 && outstanding > 3 ? 1 : 0;
          return { poItemId: item.id, received: outstanding, accepted: outstanding - damaged, rejected: 0, damaged };
        });
        const result = await deps.purchasing.receive(po.id, { lines, idempotencyKey: `demo-gr-${i}`, notes: note(i + 1) }, a.receiver);
        if (!result.duplicate) counts.goodsReceipts += 1;
      }
      progress.tick();
    }

    /* ---------------- Sales orders ---------------- */
    const soTargets = soTargetList(targets.salesOrders);
    progress.start("Sales orders", soTargets.length);
    const invoiceIds: string[] = [];
    for (let i = 0; i < soTargets.length; i++) {
      const target = soTargets[i];
      step = `sales order ${i + 1}/${soTargets.length}`;
      const warehouse = pickWarehouse();
      const lineMap = new Map<string, number>();
      const lineCount = Math.min(rng.int(1, 2), products.length);
      while (lineMap.size < lineCount) lineMap.set(pickProduct(), rng.int(1, 8));
      const customerId = rng.pick(customers);
      const expectedDate = iso(businessDay(rng.int(1, 88)));
      const unitPrices = [...lineMap.keys()].map(() => rng.int(150, 1200));
      const a = actors.forBranch(warehouse);

      let so = await prisma.salesOrder.findFirst({ where: { companyId: await companyOf(prisma), notes: note(100 + i) }, include: { items: true } });
      if (!so) {
        const created = await deps.sales.create(
          {
            customerId,
            warehouseId: warehouse.id,
            expectedDate,
            notes: note(100 + i),
            lines: [...lineMap.entries()].map(([productId, quantity], index) => ({ productId, quantity, unitPrice: unitPrices[index] })),
          },
          a.seller
        );
        counts.salesOrders += 1;
        so = await prisma.salesOrder.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
      }
      if (target === "draft") {
        progress.tick();
        continue;
      }
      if (target === "cancelled") {
        if (["Draft", "Confirmed", "Partially Fulfilled"].includes(so.status)) await deps.sales.cancel(so.id, a.seller);
        progress.tick();
        continue;
      }
      if (so.status === "Draft") {
        try {
          await deps.sales.confirm(so.id, a.seller);
        } catch {
          progress.tick();
          continue; // not enough available stock for this warehouse/product
        }
        so = await prisma.salesOrder.findUniqueOrThrow({ where: { id: so.id }, include: { items: true } });
      }
      if (target === "confirmed") {
        progress.tick();
        continue;
      }
      if (["Confirmed", "Partially Fulfilled"].includes(so.status)) {
        const lines = so.items.map((item) => {
          const outstanding = item.quantity - item.quantityFulfilled;
          return { soItemId: item.id, quantity: target === "partial" ? Math.max(1, Math.floor(outstanding / 2)) : outstanding };
        });
        const result = await deps.sales.dispatch(so.id, { lines, idempotencyKey: `demo-sd-${i}` }, a.dispatcher);
        if (!result.duplicate) counts.dispatches += 1;
      }
      // Collected for every order (also on resume) so payments cover them.
      const invoice = await prisma.invoice.findUnique({ where: { salesOrderId: so.id }, select: { id: true } });
      if (invoice && !invoiceIds.includes(invoice.id)) invoiceIds.push(invoice.id);
      progress.tick();
    }
    counts.invoices = invoiceIds.length;

    /* ---------------- Payments ---------------- */
    progress.start("Payments", invoiceIds.length);
    for (let i = 0; i < invoiceIds.length; i++) {
      step = `payment ${i + 1}/${invoiceIds.length}`;
      // Drawn before any early exit so a resumed run consumes the same sequence.
      const mode = rng.int(0, 2);
      const method = rng.pick(PAYMENT_METHODS);
      const paidDaysAgo = rng.int(0, 20);
      const existing = await prisma.payment.findUnique({ where: { idempotencyKey: `demo-pay-${i}` } });
      if (mode === 0 || existing) {
        progress.tick();
        continue;
      }
      const invoice = await deps.finance.getInvoice(invoiceIds[i], actors.cashier);
      if (invoice.balance > 0) {
        const amount = mode === 2 ? invoice.balance : Math.max(1, Math.floor(invoice.balance / 2));
        await deps.finance.recordPayment(
          invoiceIds[i],
          { amount, method, reference: `DEMO-PAY-${i + 1}`, paidAt: iso(businessDay(paidDaysAgo)), idempotencyKey: `demo-pay-${i}` },
          actors.cashier
        );
        counts.payments += 1;
      }
      progress.tick();
    }

    /* ---------------- Transfers ---------------- */
    progress.start("Transfers", targets.transfers);
    for (let i = 0; i < targets.transfers; i++) {
      step = `transfer ${i + 1}/${targets.transfers}`;
      const from = warehouses[i % warehouses.length];
      const to = warehouses[(i + 1) % warehouses.length];
      const productId = pickProduct();
      const quantity = rng.int(1, 5);
      if (from.id === to.id) {
        progress.tick();
        continue;
      }
      const fromActors = actors.forBranch(from);
      const toActors = actors.forBranch(to);
      let transfer = await prisma.transfer.findFirst({ where: { companyId: await companyOf(prisma), notes: note(200 + i) }, include: { items: true } });
      if (!transfer) {
        const created = await deps.transfers.create(
          { fromWarehouseId: from.id, toWarehouseId: to.id, notes: note(200 + i), lines: [{ productId, quantity }] },
          fromActors.stockUser
        );
        counts.transfers += 1;
        transfer = await prisma.transfer.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
      }
      const phase = i % 4;
      if (phase === 0) {
        progress.tick();
        continue;
      }
      if (transfer.status === "Submitted") {
        try {
          const approver = fromActors.approver.id === fromActors.stockUser.id ? toActors.approver : fromActors.approver;
          await deps.transfers.approve(transfer.id, approver);
          transfer = await prisma.transfer.findUniqueOrThrow({ where: { id: transfer.id }, include: { items: true } });
        } catch {
          progress.tick();
          continue;
        }
      }
      if (phase === 1) {
        progress.tick();
        continue;
      }
      if (transfer.status === "Approved") {
        try {
          await deps.transfers.dispatch(transfer.id, { idempotencyKey: `demo-trf-dispatch-${i}` }, fromActors.stockUser);
          transfer = await prisma.transfer.findUniqueOrThrow({ where: { id: transfer.id }, include: { items: true } });
        } catch {
          progress.tick();
          continue; // no source stock for that product here
        }
      }
      if (phase === 2) {
        progress.tick();
        continue;
      }
      if (["In Transit", "Partially Received"].includes(transfer.status)) {
        await deps.transfers.receive(
          transfer.id,
          { lines: transfer.items.map((item) => ({ transferItemId: item.id, quantity: item.quantityRequested - item.quantityReceived })), idempotencyKey: `demo-trf-receive-${i}` },
          toActors.receiver
        );
      }
      progress.tick();
    }

    /* ---------------- Stock counts ---------------- */
    progress.start("Stock counts", targets.stockCounts);
    for (let i = 0; i < targets.stockCounts; i++) {
      step = `stock count ${i + 1}/${targets.stockCounts}`;
      const warehouse = warehouses[i % warehouses.length];
      const a = actors.forBranch(warehouse);
      let count = await prisma.stockCount.findFirst({ where: { companyId: await companyOf(prisma), notes: note(300 + i) }, include: { items: true } });
      if (!count) {
        const created = await deps.counts.create({ warehouseId: warehouse.id, notes: note(300 + i) }, a.stockUser);
        count = await prisma.stockCount.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
        counts.stockCounts += 1;
      }
      if (count.status === "Counting" || count.status === "Submitted") {
        const lines = count.items.map((item, index) => ({
          itemId: item.id,
          countedQuantity: i === 2 && index === 0 ? Math.max(0, item.systemQuantity - 1) : item.systemQuantity,
        }));
        if (lines.length > 0) await deps.counts.saveLines(count.id, { lines }, a.stockUser);
        await deps.counts.approve(count.id, a.stockUser);
        count = await prisma.stockCount.findUniqueOrThrow({ where: { id: count.id }, include: { items: true } });
      }
      if (i < 2 && count.status === "Approved") {
        await deps.counts.post(count.id, { idempotencyKey: `demo-post-${i}` }, a.stockUser);
      }
      progress.tick();
    }

    /* ---------------- Adjustments ---------------- */
    progress.start("Adjustments", targets.adjustments);
    for (let i = 0; i < targets.adjustments; i++) {
      step = `adjustment ${i + 1}/${targets.adjustments}`;
      const warehouse = pickWarehouse();
      const productId = pickProduct();
      const quantity = rng.int(2, 9);
      const result = await deps.inventory.adjust(
        {
          productId,
          warehouseId: warehouse.id,
          type: "increase",
          quantity,
          reason: "Demo data adjustment for cycle count",
          reference: `DEMO-ADJ-${i + 1}`,
          idempotencyKey: `demo-adj-${i}`,
        },
        actors.forBranch(warehouse).stockUser
      );
      if (!result.duplicate) counts.adjustments += 1;
      progress.tick();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed at ${step}: ${message}`);
  }
}

/* ------------------------------------------------------------------ */
/* Top-up: stock the warehouses and bring the sales side to life      */
/* ------------------------------------------------------------------ */

const TOPUP_STOCK_ROUNDS = 2;
const TOPUP_QUOTATIONS = 10;
const TOPUP_COUNTS = 2;

/**
 * Additive follow-up to the first apply: posts more stock, then progresses the
 * existing DEMO-tagged draft sales orders as far as the real state machine and
 * stock allow (confirm, full/partial dispatch, invoices, payments), adds
 * quotations and stock counts. Every step is found by its stable note or
 * idempotency key, so a second run (or a resumed run) adds nothing twice.
 */
async function topUpFlows(
  prisma: PrismaService,
  deps: FlowDeps,
  actors: ActorRefs,
  refs: FlowRefs,
  rng: Rng,
  counts: DemoCounts
): Promise<void> {
  const { productIds: products, supplierIds: suppliers, customerIds: customers, warehouses } = refs;
  const companyId = await companyOf(prisma);
  const progress = new Progress();
  let step = "starting";

  try {
    /* 1. Stock every warehouse so confirmations can reserve. */
    progress.start("Stocking receipts", warehouses.length * TOPUP_STOCK_ROUNDS);
    for (let w = 0; w < warehouses.length; w++) {
      for (let round = 0; round < TOPUP_STOCK_ROUNDS; round++) {
        const warehouse = warehouses[w];
        const index = w * TOPUP_STOCK_ROUNDS + round;
        step = `stocking purchase order ${index + 1}`;
        const a = actors.forBranch(warehouse);
        // Every demo product in every warehouse, so confirmations can reserve.
        const lines = products.map((productId) => ({ productId, quantity: rng.int(50, 100), unitCost: rng.int(100, 900) }));
        let po = await prisma.purchaseOrder.findFirst({ where: { companyId, notes: `${TOPUP_TAG} #S${index}` }, include: { items: true } });
        if (!po) {
          const created = await deps.purchasing.create(
            { supplierId: rng.pick(suppliers), warehouseId: warehouse.id, expectedDate: iso(businessDay(rng.int(5, 60))), notes: `${TOPUP_TAG} #S${index}`, lines },
            a.purchaser
          );
          counts.purchaseOrders += 1;
          po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
        }
        if (po.status === "Draft") {
          await deps.purchasing.submit(po.id, a.purchaser);
          po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { items: true } });
        }
        if (po.status === "Submitted") {
          await deps.purchasing.approve(po.id, a.approver);
          po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, include: { items: true } });
        }
        if (["Approved", "Partially Received", "Overdue"].includes(po.status)) {
          const receiptLines = po.items
            .filter((item) => item.quantityOrdered > item.quantityReceived)
            .map((item) => {
              const outstanding = item.quantityOrdered - item.quantityReceived;
              return { poItemId: item.id, received: outstanding, accepted: outstanding, rejected: 0, damaged: 0 };
            });
          if (receiptLines.length > 0) {
            const receipt = await deps.purchasing.receive(
              po.id,
              { lines: receiptLines, idempotencyKey: `demo-topup-gr-${index}`, notes: `${TOPUP_TAG} #S${index}` },
              a.receiver
            );
            if (!receipt.duplicate) counts.goodsReceipts += 1;
          }
        }
        progress.tick();
      }
    }

    /* 2. Progress existing demo sales orders (never below 20% drafts). */
    const demoOrders = await prisma.salesOrder.findMany({
      where: { companyId, notes: { startsWith: `${DEMO_TAG} #` } },
      include: { items: true },
      orderBy: { number: "asc" },
    });
    const drafts = demoOrders.filter((so) => so.status === "Draft");
    const keepDrafts = Math.floor(demoOrders.length * 0.2);
    const toProcess = drafts.slice(0, Math.max(0, drafts.length - keepDrafts));
    progress.start("Sales orders progressed", toProcess.length);
    for (let i = 0; i < toProcess.length; i++) {
      const so = toProcess[i];
      step = `sales order ${so.number}`;
      const warehouse = warehouses.find((entry) => entry.id === so.warehouseId) ?? warehouses[0];
      const a = actors.forBranch(warehouse);
      try {
        await deps.sales.confirm(so.id, a.seller);
      } catch {
        progress.tick();
        continue; // still not enough stock: stays Draft
      }
      // Spread: every third left confirmed, every third partially dispatched,
      // the rest fully dispatched (which also creates the invoice).
      const mode = i % 3;
      if (mode !== 2) {
        const fresh = await prisma.salesOrder.findUniqueOrThrow({ where: { id: so.id }, include: { items: true } });
        if (["Confirmed", "Partially Fulfilled"].includes(fresh.status)) {
          const lines = fresh.items
            .filter((item) => item.quantityFulfilled < item.quantity)
            .map((item) => {
              const outstanding = item.quantity - item.quantityFulfilled;
              return { soItemId: item.id, quantity: mode === 1 ? Math.max(1, Math.floor(outstanding / 2)) : outstanding };
            });
          if (lines.length > 0) {
            try {
              const result = await deps.sales.dispatch(so.id, { lines, idempotencyKey: `demo-topup-sd-${so.number}` }, a.dispatcher);
              if (!result.duplicate) counts.dispatches += 1;
            } catch {
              /* insufficient stock: stays Confirmed */
            }
          }
        }
      }
      progress.tick();
    }

    /* 3. Payments on the demo invoices (never above the balance). */
    const demoInvoices = await prisma.invoice.findMany({
      where: { companyId, salesOrder: { notes: { startsWith: `${DEMO_TAG} #` } } },
      include: { payments: true, salesOrder: { include: { items: true } } },
      orderBy: { number: "asc" },
    });
    progress.start("Payments", demoInvoices.length);
    for (let i = 0; i < demoInvoices.length; i++) {
      const invoice = demoInvoices[i];
      step = `payment for ${invoice.number}`;
      const total = (invoice.salesOrder?.items ?? []).reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
      const paid = invoice.payments.filter((p) => p.status === "Posted").reduce((sum, p) => sum + Number(p.amount), 0);
      const balance = total - paid;
      const mode = i % 3; // 0 full, 1 partial, 2 unpaid
      if (balance > 0 && mode < 2) {
        const amount = mode === 0 ? balance : Math.max(1, Math.floor(balance / 2));
        const result = await deps.finance.recordPayment(
          invoice.id,
          { amount, method: rng.pick(PAYMENT_METHODS), reference: `DEMO-TOPUP-PAY-${i + 1}`, paidAt: iso(businessDay(rng.int(0, 60))), idempotencyKey: `demo-topup-pay-${i}` },
          actors.cashier
        );
        if (!result.payment.duplicate) counts.payments += 1;
      }
      progress.tick();
    }

    /* 4. Quotations up to a round total, with mixed statuses. */
    const existingQuotations = await prisma.quotation.count({ where: { companyId, notes: { startsWith: DEMO_TAG } } });
    const quotasToAdd = Math.max(0, TOPUP_QUOTATIONS - existingQuotations);
    progress.start("Quotations", quotasToAdd);
    const statuses = ["Draft", "Sent", "Accepted", "Rejected"] as const;
    for (let i = 0; i < quotasToAdd; i++) {
      const index = existingQuotations + i;
      step = `quotation ${index + 1}`;
      const warehouse = warehouses[index % warehouses.length];
      const a = actors.forBranch(warehouse);
      const created = await deps.quotations.create(
        {
          customerId: rng.pick(customers),
          branchId: warehouse.branchId,
          validUntil: iso(businessDay(-rng.int(5, 30))),
          notes: `${DEMO_TAG} #Q${index + 1}`,
          lines: [{ productId: rng.pick(products), quantity: rng.int(1, 10), unitPrice: rng.int(150, 1200) }],
        },
        a.seller
      );
      counts.quotations += 1;
      const status = statuses[index % statuses.length];
      if (status !== "Draft") await deps.quotations.setStatus(created.id, { status }, a.seller);
      progress.tick();
    }

    /* 5. Two more stock counts. */
    progress.start("Stock counts", TOPUP_COUNTS);
    for (let i = 0; i < TOPUP_COUNTS; i++) {
      const index = 305 + i;
      step = `stock count ${index}`;
      const warehouse = warehouses[(i + 1) % warehouses.length];
      const a = actors.forBranch(warehouse);
      let count = await prisma.stockCount.findFirst({ where: { companyId, notes: note(index) }, include: { items: true } });
      if (!count) {
        const created = await deps.counts.create({ warehouseId: warehouse.id, notes: note(index) }, a.stockUser);
        count = await prisma.stockCount.findUniqueOrThrow({ where: { id: created.id }, include: { items: true } });
        counts.stockCounts += 1;
      }
      if (["Counting", "Submitted"].includes(count.status)) {
        const lines = count.items.map((item) => ({ itemId: item.id, countedQuantity: item.systemQuantity }));
        if (lines.length > 0) await deps.counts.saveLines(count.id, { lines }, a.stockUser);
        await deps.counts.approve(count.id, a.stockUser);
      }
      progress.tick();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed at ${step}: ${message}`);
  }
}

/** What a top-up would add, from the current data (approximate for stock-dependent steps). */
async function topUpPreview(prisma: PrismaService, warehouses: number): Promise<DemoCounts> {
  const companyId = await companyOf(prisma);
  const [stockPos, demoOrders, demoDrafts, demoInvoices, demoQuotations, topupCounts] = await Promise.all([
    prisma.purchaseOrder.count({ where: { companyId, notes: { startsWith: TOPUP_TAG } } }),
    prisma.salesOrder.count({ where: { companyId, notes: { startsWith: `${DEMO_TAG} #` } } }),
    prisma.salesOrder.count({ where: { companyId, notes: { startsWith: `${DEMO_TAG} #` }, status: "Draft" } }),
    prisma.invoice.count({ where: { companyId, salesOrder: { notes: { startsWith: `${DEMO_TAG} #` } } } }),
    prisma.quotation.count({ where: { companyId, notes: { startsWith: DEMO_TAG } } }),
    prisma.stockCount.count({ where: { companyId, notes: { startsWith: `${DEMO_TAG} #30` } } }),
  ]);
  const counts = emptyCounts();
  counts.purchaseOrders = Math.max(0, warehouses * TOPUP_STOCK_ROUNDS - stockPos);
  counts.goodsReceipts = counts.purchaseOrders;
  counts.dispatches = Math.max(0, demoDrafts - Math.floor(demoOrders * 0.2));
  counts.payments = demoInvoices;
  counts.quotations = Math.max(0, TOPUP_QUOTATIONS - demoQuotations);
  counts.stockCounts = Math.max(0, TOPUP_COUNTS - Math.max(0, topupCounts - 3));
  return counts;
}

/** The single company of this deployment (cached per process). */
let cachedCompanyId: string | undefined;
async function companyOf(prisma: PrismaService): Promise<string> {
  if (!cachedCompanyId) {
    const company = await prisma.company.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
    if (!company) throw new Error("no company found in this database");
    cachedCompanyId = company.id;
  }
  return cachedCompanyId;
}

/* ------------------------------------------------------------------ */
/* Core (exported for tests)                                           */
/* ------------------------------------------------------------------ */

export async function runDemoData(
  prisma: PrismaService,
  options: { apply: boolean; allowRerun?: boolean; targets?: Partial<DemoTargets>; topUp?: boolean }
): Promise<DemoDataResult> {
  const targets = targetsWith(options.targets);
  const inspection = await inspect(prisma);
  const notes = [
    "dispatches, receipts, invoices and movements are dated by the real flows (today); only expected and paid dates are backdated",
    "overdue invoices are not generated: invoices issue at dispatch with a 30-day due date",
  ];
  if (!inspection.companyId) {
    return { dryRun: !options.apply, companyId: "", alreadyApplied: false, counts: emptyCounts(), problems: inspection.problems, notes };
  }
  const companyId = inspection.companyId;
  const alreadyApplied = inspection.marker !== null;
  const problems: string[] = [...inspection.problems];

  const actorsResult = await loadActors(prisma, companyId);
  if ("missing" in actorsResult) {
    return {
      dryRun: !options.apply,
      companyId,
      alreadyApplied,
      counts: emptyCounts(),
      problems: [...problems, ...actorsResult.missing.map((m) => `missing actor: ${m}`)],
      notes,
    };
  }
  if (inspection.warehouses.length < 2) problems.push("at least two active warehouses are needed for transfers");
  // A top-up is meant to run on top of an applied demo, so the marker and the
  // earlier demo documents do not block it (it finds its own work by note/key).
  if (!options.topUp) {
    if (inspection.demoTaggedPOs > 0 && !alreadyApplied && !options.allowRerun) {
      problems.push(
        `found ${inspection.demoTaggedPOs} existing "${DEMO_TAG}" purchase orders without a completion marker (an earlier apply stopped part-way); pass --allow-rerun to resume without duplicating them`
      );
    }
    if (alreadyApplied && !options.allowRerun) {
      problems.push("demo data was already applied (marker demo.data.version exists); pass --allow-rerun to run again");
    }
  }

  const mastersPlan: DemoCounts = {
    ...emptyCounts(),
    categories: Math.max(0, targets.categories - inspection.categoryCount),
    units: Math.max(0, 5 - inspection.unitCount),
    products: Math.max(0, targets.products - inspection.productCount),
    suppliers: Math.max(0, targets.suppliers - inspection.supplierCount),
    customers: Math.max(0, targets.customers - inspection.customerCount),
  };
  const planned: DemoCounts = options.topUp
    ? { ...mastersPlan, ...(await topUpPreview(prisma, inspection.warehouses.length)) }
    : {
        ...mastersPlan,
        purchaseOrders: alreadyApplied ? 0 : targets.purchaseOrders,
        goodsReceipts: alreadyApplied ? 0 : Math.round(targets.purchaseOrders * 0.75),
        salesOrders: alreadyApplied ? 0 : targets.salesOrders,
        dispatches: alreadyApplied ? 0 : Math.round(targets.salesOrders * 0.6),
        invoices: alreadyApplied ? 0 : Math.round(targets.salesOrders * 0.6),
        payments: alreadyApplied ? 0 : Math.round(targets.salesOrders * 0.5),
        transfers: alreadyApplied ? 0 : targets.transfers,
        stockCounts: alreadyApplied ? 0 : targets.stockCounts,
        adjustments: alreadyApplied ? 0 : targets.adjustments,
      };

  if (!options.apply || problems.length > 0) {
    return { dryRun: !options.apply, companyId, alreadyApplied, counts: planned, problems, notes };
  }

  const rng = new Rng(mulberry32(SEED));
  const audit = new AuditService(prisma);
  const scope = new BranchScopeService(prisma);
  const deps: FlowDeps = {
    purchasing: new PurchasingService(prisma, audit, scope),
    sales: new SalesService(prisma, audit, scope),
    finance: new FinanceService(prisma, audit, scope),
    inventory: new InventoryService(prisma, audit, scope),
    transfers: new TransfersService(prisma, audit, scope),
    counts: new CountsService(prisma, audit, scope),
    quotations: new QuotationsService(prisma, audit, scope),
  };

  const counts = emptyCounts();
  console.log("Creating master data (categories, units, products, suppliers, customers)…");
  Object.assign(counts, await ensureMasters(prisma, companyId, mastersPlan));

  const productIds = (await prisma.product.findMany({ where: { companyId, status: "Active" }, select: { id: true, sku: true }, orderBy: { sku: "asc" } }))
    .filter((p) => p.sku.startsWith("DEMO-SKU-"))
    .map((p) => p.id);
  const supplierIds = (await prisma.supplier.findMany({ where: { companyId, status: "Active" }, select: { id: true, code: true }, orderBy: { code: "asc" } }))
    .filter((s) => s.code.startsWith("DEMO-SUP-"))
    .map((s) => s.id);
  const customerIds = (await prisma.customer.findMany({ where: { companyId, status: "Active" }, select: { id: true, code: true }, orderBy: { code: "asc" } }))
    .filter((c) => c.code.startsWith("DEMO-CUS-"))
    .map((c) => c.id);

  const refs = { productIds, supplierIds, customerIds, warehouses: inspection.warehouses };
  if (options.topUp) {
    console.log("Topping up stock and progressing the demo sales orders…");
    await topUpFlows(prisma, deps, actorsResult, refs, rng, counts);
  } else {
    console.log("Creating documents through the application services…");
    await runFlows(prisma, deps, actorsResult, refs, rng, counts, targets);
  }

  const markerValue = { version: DEMO_VERSION, appliedAt: new Date().toISOString(), counts: { ...counts } };
  await prisma.companySetting.upsert({
    where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } },
    create: { companyId, key: DEMO_MARKER_KEY, value: markerValue },
    update: { value: markerValue },
  });

  return { dryRun: false, companyId, alreadyApplied, counts, problems: [], notes };
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

/** The script's client: same schema, but generous transaction limits. */
export function buildDemoClient(connectionString: string): PrismaService {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    transactionOptions: TX_OPTIONS,
  }) as unknown as PrismaService;
}

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await new Promise<string>((resolve) => rl.question(question, resolve))).trim();
  } finally {
    rl.close();
  }
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function printCounts(title: string, counts: DemoCounts): void {
  console.log(title);
  const lines: [string, number][] = [
    ["categories", counts.categories],
    ["units", counts.units],
    ["products", counts.products],
    ["suppliers", counts.suppliers],
    ["customers", counts.customers],
    ["purchaseOrders", counts.purchaseOrders],
    ["goodsReceipts", counts.goodsReceipts],
    ["salesOrders", counts.salesOrders],
    ["dispatches", counts.dispatches],
    ["invoices", counts.invoices],
    ["payments", counts.payments],
    ["transfers", counts.transfers],
    ["stockCounts", counts.stockCounts],
    ["adjustments", counts.adjustments],
    ["quotations", counts.quotations],
  ];
  for (const [label, value] of lines) console.log(`  ${label}: ${value}`);
}

async function main(): Promise<void> {
  const argv = process.argv;
  if (!argv.includes("--confirm")) throw new Error("Refusing to run without --confirm");
  const apply = argv.includes("--apply");
  const allowRerun = argv.includes("--allow-rerun");
  const topUp = argv.includes("--top-up");

  const connectionString = await resolveDatabaseUrl();
  console.log(`Target: ${describeTarget(connectionString)}`);
  const expected = databaseName(connectionString);
  const supplied = argument("--confirm-database-name") ?? (await ask(`Type the database name (${expected}) to continue: `));
  if (supplied !== expected) throw new Error("Database name confirmation did not match; no change was made");

  const prisma = buildDemoClient(connectionString);
  try {
    // Inspect first so a refused apply never reaches the backup prompt.
    const preview = await runDemoData(prisma, { apply: false, allowRerun, topUp });
    for (const text of preview.notes) console.log(`Note: ${text}`);
    if (preview.problems.length > 0) {
      console.log("Problems:");
      for (const problem of preview.problems) console.log(`  - ${problem}`);
      if (apply) throw new Error("Problems above must be resolved first; nothing was written");
      printCounts("Would create:", preview.counts);
      return;
    }
    if (!apply) {
      console.log("Dry run only - nothing was written. Take a backup, then re-run with --apply to create this data.");
      printCounts("Would create:", preview.counts);
      return;
    }

    const answer = await ask('Type "backup-taken" to continue: ');
    if (answer !== "backup-taken") throw new Error('Confirmation not given; type "backup-taken" after taking a backup');

    const started = Date.now();
    try {
      const result = await runDemoData(prisma, { apply: true, allowRerun, topUp });
      printCounts("Created:", result.counts);
      console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`\nThe run stopped: ${message}`);
      console.error("Nothing was deleted or overwritten. To resume exactly where it stopped, run:");
      console.error(`  npm run demo:data -- --confirm --apply --allow-rerun${argv.includes("--confirm-database-name") ? ` --confirm-database-name ${expected}` : ""}`);
      throw error;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
