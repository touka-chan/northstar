/**
 * Additive demo-data generator for the public portfolio demo.
 *
 * Default mode is a DRY RUN: it never writes and prints exactly what an apply
 * would create. Nothing is written without BOTH --confirm and --apply (plus
 * typing "backup-taken" first).
 *
 * Idempotency: a CompanySetting marker (demo.data.version) is written after
 * every flow. A second apply is refused unless --allow-rerun is passed; with
 * the flag, master records are never duplicated (deterministic DEMO codes).
 * Masters are created in one transaction; each document then goes through the
 * application's own services (their own transactions, exactly like a real API
 * call), and the marker is written last. If a run dies mid-apply, the documents
 * created so far are valid real-flow documents tagged "Demo data", and a re-run
 * refuses instead of duplicating them.
 *
 * The script NEVER deletes, truncates or updates existing rows, and never
 * touches users, roles, passwords or settings (other than its own marker).
 *
 * Usage (from apps/api):
 *   npm run demo:data -- --confirm                            dry run
 *   npm run demo:data -- --confirm --apply                    apply
 *   npm run demo:data -- --confirm --apply --allow-rerun      apply again
 */
import "dotenv/config";
import readline from "node:readline";
import { AuditService } from "../src/audit/audit.service";
import { BranchScopeService } from "../src/common/common.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { PurchasingService } from "../src/purchasing/purchasing.service";
import { SalesService } from "../src/sales/sales.service";
import { FinanceService } from "../src/finance/finance.service";
import { InventoryService } from "../src/inventory/inventory.service";
import { TransfersService } from "../src/stock/transfers.service";
import { CountsService } from "../src/stock/counts.service";
import type { AuthUser } from "../src/common/auth-user";
import { resolveDatabaseUrl } from "./credentials";
import { databaseName, describeTarget } from "./backup-lib";

export const DEMO_MARKER_KEY = "demo.data.version";
export const DEMO_VERSION = 1;
export const DEMO_TAG = "Demo data";
const SEED = 20261221;

const TARGETS = { categories: 7, products: 30, suppliers: 12, customers: 20, purchaseOrders: 32, salesOrders: 55, transfers: 8, stockCounts: 3, adjustments: 4 } as const;
const PAYMENT_METHODS = ["Cash", "Bank transfer", "Check", "GCash"] as const;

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
});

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

  const forBranch = (Ref: WarehouseRef): ActorRefs => {
    const canAccess = (permission: string, excludeId?: string) =>
      users.find(
        (user) =>
          user.id !== excludeId &&
          user.branchAccess.some((entry) => entry.branchId === Ref.branchId) &&
          user.roles.some((r) => r.role.permissions.some((p) => p.permission.code === permission))
      );
    const pick = (permission: string, fallback: AuthUser, excludeId?: string): AuthUser => {
      const found = canAccess(permission, excludeId);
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

function plannedMasters(inspection: Inspection): DemoCounts {
  return {
    ...emptyCounts(),
    categories: Math.max(0, TARGETS.categories - inspection.categoryCount),
    units: Math.max(0, 5 - inspection.unitCount),
    products: Math.max(0, TARGETS.products - inspection.productCount),
    suppliers: Math.max(0, TARGETS.suppliers - inspection.supplierCount),
    customers: Math.max(0, TARGETS.customers - inspection.customerCount),
  };
}

/* ------------------------------------------------------------------ */
/* Masters (ONE transaction; existing rows are never modified)         */
/* ------------------------------------------------------------------ */

async function ensureMasters(
  prisma: PrismaService,
  companyId: string,
  plan: DemoCounts
): Promise<DemoCounts> {
  const created = emptyCounts();
  await prisma.$transaction(async (tx) => {
    const categoryByName = new Map<string, string>();
    for (const name of CATEGORY_NAMES) {
      const existing = await tx.category.findFirst({ where: { companyId, name } });
      if (existing) categoryByName.set(name, existing.id);
      else if (created.categories < plan.categories) {
        const row = await tx.category.create({ data: { companyId, name } });
        categoryByName.set(name, row.id);
        created.categories += 1;
      }
    }

    for (const code of UNIT_CODES) {
      const existing = await tx.unitOfMeasure.findFirst({ where: { companyId, code } });
      if (!existing && created.units < plan.units) {
        await tx.unitOfMeasure.create({ data: { companyId, code, name: code, precision: 0 } });
        created.units += 1;
      }
    }

    const pcUnit = await tx.unitOfMeasure.findFirst({ where: { companyId, code: "PC" } });
    const existingSkus = new Set((await tx.product.findMany({ where: { companyId }, select: { sku: true } })).map((p) => p.sku));
    let index = 0;
    for (const [name, categoryName, cost, price] of PRODUCT_DEFS) {
      if (created.products >= plan.products) break;
      index += 1;
      const sku = `DEMO-SKU-${String(index).padStart(2, "0")}`;
      if (existingSkus.has(sku)) continue;
      await tx.product.create({
        data: {
          companyId,
          sku,
          name,
          categoryId: categoryByName.get(categoryName) ?? undefined,
          uomId: pcUnit?.id,
          sellingPrice: price,
          purchaseCost: cost,
          reorderLevel: 10,
          status: "Active",
        },
      });
      created.products += 1;
    }

    const existingSupplierCodes = new Set((await tx.supplier.findMany({ where: { companyId }, select: { code: true } })).map((s) => s.code));
    for (let i = 0; i < SUPPLIER_NAMES.length && created.suppliers < plan.suppliers; i++) {
      const code = `DEMO-SUP-${String(i + 1).padStart(2, "0")}`;
      if (existingSupplierCodes.has(code)) continue;
      await tx.supplier.create({ data: { companyId, code, name: SUPPLIER_NAMES[i], terms: "Net 30", status: "Active" } });
      created.suppliers += 1;
    }

    const existingCustomerCodes = new Set((await tx.customer.findMany({ where: { companyId }, select: { code: true } })).map((c) => c.code));
    for (let i = 0; i < CUSTOMER_NAMES.length && created.customers < plan.customers; i++) {
      const code = `DEMO-CUS-${String(i + 1).padStart(2, "0")}`;
      if (existingCustomerCodes.has(code)) continue;
      await tx.customer.create({ data: { companyId, code, name: CUSTOMER_NAMES[i], status: "Active" } });
      created.customers += 1;
    }
  });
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
}

interface FlowRefs {
  productIds: string[];
  supplierIds: string[];
  customerIds: string[];
  warehouses: WarehouseRef[];
}

async function runFlows(
  prisma: PrismaService,
  deps: FlowDeps,
  actors: ActorRefs,
  refs: FlowRefs,
  rng: Rng,
  counts: DemoCounts
): Promise<void> {
  const { productIds: products, supplierIds: suppliers, customerIds: customers, warehouses } = refs;
  if (products.length === 0 || suppliers.length === 0 || customers.length === 0 || warehouses.length < 2) {
    throw new Error("Not enough products, suppliers, customers or warehouses to generate documents");
  }
  const pickProduct = (): string => rng.pick(products);
  const pickWarehouse = (): WarehouseRef => rng.pick(warehouses);

  /* Purchase orders (32) across branches. Received stock feeds the sales below. */
  const poTargets = [
    ...Array.from({ length: 5 }, () => "draft" as const),
    ...Array.from({ length: 5 }, () => "submitted" as const),
    ...Array.from({ length: 6 }, () => "approved" as const),
    ...Array.from({ length: 6 }, () => "partial" as const),
    ...Array.from({ length: 10 }, () => "received" as const),
  ];
  for (let i = 0; i < poTargets.length; i++) {
    const target = poTargets[i];
    const warehouse = pickWarehouse();
    const lineMap = new Map<string, number>();
    const lineCount = rng.int(1, 3);
    while (lineMap.size < lineCount) lineMap.set(pickProduct(), rng.int(10, 60));
    const a = actors.forBranch(warehouse);
    const created = await deps.purchasing.create(
      {
        supplierId: rng.pick(suppliers),
        warehouseId: warehouse.id,
        expectedDate: iso(businessDay(rng.int(3, 89))),
        terms: "Net 30",
        notes: note(i + 1),
        lines: [...lineMap.entries()].map(([productId, quantity]) => ({ productId, quantity, unitCost: rng.int(100, 900) })),
      },
      a.purchaser
    );
    counts.purchaseOrders += 1;
    const items = created.items;
    if (target === "draft") continue;
    await deps.purchasing.submit(created.id, a.purchaser);
    if (target === "submitted") continue;
    await deps.purchasing.approve(created.id, a.approver);
    if (target === "approved") continue;
    const lines = items.map((item, idx) => {
      if (target === "partial") {
        const received = Math.max(1, Math.floor(item.quantityOrdered / 2));
        return { poItemId: item.id, received, accepted: received, rejected: 0, damaged: 0 };
      }
      const damaged = idx === 0 && item.quantityOrdered > 3 ? 1 : 0;
      return { poItemId: item.id, received: item.quantityOrdered, accepted: item.quantityOrdered - damaged, rejected: 0, damaged };
    });
    await deps.purchasing.receive(created.id, { lines, idempotencyKey: `demo-gr-${i}`, notes: note(i + 1) }, a.receiver);
    counts.goodsReceipts += 1;
  }

  /* Receipts have stocked the warehouses; every PO above also left some stock
     untouched, so sales confirmations below draw on those balances. */

  /* Sales orders (55). Small quantities against freshly received stock. */
  const soTargets = [
    ...Array.from({ length: 8 }, () => "draft" as const),
    ...Array.from({ length: 12 }, () => "confirmed" as const),
    ...Array.from({ length: 8 }, () => "partial" as const),
    ...Array.from({ length: 22 }, () => "fulfilled" as const),
    ...Array.from({ length: 5 }, () => "cancelled" as const),
  ];
  const invoiceIds: string[] = [];
  for (let i = 0; i < soTargets.length; i++) {
    const target = soTargets[i];
    const warehouse = pickWarehouse();
    const lineMap = new Map<string, number>();
    const lineCount = rng.int(1, 2);
    while (lineMap.size < lineCount) lineMap.set(pickProduct(), rng.int(1, 8));
    const a = actors.forBranch(warehouse);
    const created = await deps.sales.create(
      {
        customerId: rng.pick(customers),
        warehouseId: warehouse.id,
        expectedDate: iso(businessDay(rng.int(1, 88))),
        notes: note(100 + i),
        lines: [...lineMap.entries()].map(([productId, quantity]) => ({ productId, quantity, unitPrice: rng.int(150, 1200) })),
      },
      a.seller
    );
    counts.salesOrders += 1;
    if (target === "draft") continue;
    if (target === "cancelled") {
      await deps.sales.cancel(created.id, a.seller);
      continue;
    }
    let confirmed = true;
    try {
      await deps.sales.confirm(created.id, a.seller);
    } catch {
      confirmed = false; // not enough available stock for this warehouse/product
    }
    if (!confirmed || target === "confirmed") continue;
    const lines = created.items.map((item) => ({
      soItemId: item.id,
      quantity: target === "partial" ? Math.max(1, Math.floor(item.quantity / 2)) : item.quantity,
    }));
    await deps.sales.dispatch(created.id, { lines, idempotencyKey: `demo-sd-${i}` }, a.dispatcher);
    counts.dispatches += 1;
    const invoice = await prisma.invoice.findUnique({ where: { salesOrderId: created.id }, select: { id: true } });
    if (invoice) invoiceIds.push(invoice.id);
  }
  counts.invoices = invoiceIds.length;

  /* Payments (paid / partial / unpaid mix). paidAt is backdated a few days. */
  for (let i = 0; i < invoiceIds.length; i++) {
    const mode = rng.int(0, 2);
    if (mode === 0) continue;
    const invoice = await deps.finance.getInvoice(invoiceIds[i], actors.cashier);
    if (invoice.balance <= 0) continue;
    const amount = mode === 2 ? invoice.balance : Math.max(1, Math.floor(invoice.balance / 2));
    await deps.finance.recordPayment(
      invoiceIds[i],
      { amount, method: rng.pick(PAYMENT_METHODS), reference: `DEMO-PAY-${i + 1}`, paidAt: iso(businessDay(rng.int(0, 20))), idempotencyKey: `demo-pay-${i}` },
      actors.cashier
    );
    counts.payments += 1;
  }

  /* Transfers (8): submitted / approved / in transit / received in rotation.
     Source stock comes from the receipts above; a failed dispatch (no stock)
     simply leaves that transfer approved. */
  for (let i = 0; i < TARGETS.transfers; i++) {
    const from = warehouses[i % warehouses.length];
    const to = warehouses[(i + 1) % warehouses.length];
    if (from.id === to.id) continue;
    const fromActors = actors.forBranch(from);
    const toActors = actors.forBranch(to);
    const created = await deps.transfers.create(
      { fromWarehouseId: from.id, toWarehouseId: to.id, notes: note(200 + i), lines: [{ productId: pickProduct(), quantity: rng.int(1, 5) }] },
      fromActors.stockUser
    );
    counts.transfers += 1;
    const phase = i % 4;
    if (phase === 0) continue;
    try {
      await deps.transfers.approve(created.id, actors.forBranch(from).approver.id === fromActors.stockUser.id ? toActors.approver : fromActors.approver);
    } catch {
      continue;
    }
    if (phase === 1) continue;
    try {
      await deps.transfers.dispatch(created.id, { idempotencyKey: `demo-trf-dispatch-${i}` }, fromActors.stockUser);
    } catch {
      continue; // no source stock for that product here
    }
    if (phase === 2) continue;
    await deps.transfers.receive(
      created.id,
      { lines: created.items.map((item) => ({ transferItemId: item.id, quantity: item.requested })), idempotencyKey: `demo-trf-receive-${i}` },
      toActors.receiver
    );
  }

  /* Stock counts (3): two clean, one with a one-unit variance. */
  for (let i = 0; i < TARGETS.stockCounts; i++) {
    const warehouse = warehouses[i % warehouses.length];
    const a = actors.forBranch(warehouse);
    const created = await deps.counts.create({ warehouseId: warehouse.id, notes: note(300 + i) }, a.stockUser);
    counts.stockCounts += 1;
    const sheet = await deps.counts.get(created.id, a.stockUser);
    const lines = sheet.items.map((item, idx) => ({
      itemId: item.id,
      countedQuantity: i === 2 && idx === 0 ? Math.max(0, item.system - 1) : item.system,
    }));
    await deps.counts.saveLines(created.id, { lines }, a.stockUser);
    await deps.counts.approve(created.id, a.stockUser);
    if (i < 2) await deps.counts.post(created.id, { idempotencyKey: `demo-post-${i}` }, a.stockUser);
  }

  /* A few adjustments (increases only, so balances never go negative here). */
  for (let i = 0; i < TARGETS.adjustments; i++) {
    const warehouse = pickWarehouse();
    await deps.inventory.adjust(
      {
        productId: pickProduct(),
        warehouseId: warehouse.id,
        type: "increase",
        quantity: rng.int(2, 9),
        reason: "Demo data adjustment for cycle count",
        reference: `DEMO-ADJ-${i + 1}`,
        idempotencyKey: `demo-adj-${i}`,
      },
      actors.forBranch(warehouse).stockUser
    );
    counts.adjustments += 1;
  }
}

/* ------------------------------------------------------------------ */
/* Core (exported for tests)                                           */
/* ------------------------------------------------------------------ */

export async function runDemoData(
  prisma: PrismaService,
  options: { apply: boolean; allowRerun?: boolean }
): Promise<DemoDataResult> {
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
  if (inspection.demoTaggedPOs > 0 && !alreadyApplied) {
    problems.push(
      `found ${inspection.demoTaggedPOs} existing "${DEMO_TAG}" purchase orders without a completion marker (a previous apply may have stopped part-way); refusing to duplicate them`
    );
  }
  if (alreadyApplied && !options.allowRerun) {
    problems.push("demo data was already applied (marker demo.data.version exists); pass --allow-rerun to run again");
  }

  const mastersPlan = plannedMasters(inspection);
  const planned: DemoCounts = {
    ...mastersPlan,
    purchaseOrders: alreadyApplied ? 0 : TARGETS.purchaseOrders,
    goodsReceipts: alreadyApplied ? 0 : 24,
    salesOrders: alreadyApplied ? 0 : TARGETS.salesOrders,
    dispatches: alreadyApplied ? 0 : 34,
    invoices: alreadyApplied ? 0 : 34,
    payments: alreadyApplied ? 0 : 28,
    transfers: alreadyApplied ? 0 : TARGETS.transfers,
    stockCounts: alreadyApplied ? 0 : TARGETS.stockCounts,
    adjustments: alreadyApplied ? 0 : TARGETS.adjustments,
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
  };

  const counts = emptyCounts();
  const createdMasters = await ensureMasters(prisma, companyId, mastersPlan);
  Object.assign(counts, createdMasters);

  const productIds = (await prisma.product.findMany({ where: { companyId, status: "Active" }, select: { id: true, sku: true }, orderBy: { sku: "asc" } }))
    .filter((p) => p.sku.startsWith("DEMO-SKU-"))
    .map((p) => p.id);
  const supplierIds = (await prisma.supplier.findMany({ where: { companyId, status: "Active" }, select: { id: true, code: true }, orderBy: { code: "asc" } }))
    .filter((s) => s.code.startsWith("DEMO-SUP-"))
    .map((s) => s.id);
  const customerIds = (await prisma.customer.findMany({ where: { companyId, status: "Active" }, select: { id: true, code: true }, orderBy: { code: "asc" } }))
    .filter((c) => c.code.startsWith("DEMO-CUS-"))
    .map((c) => c.id);

  if (!alreadyApplied) {
    await runFlows(prisma, deps, actorsResult, { productIds, supplierIds, customerIds, warehouses: inspection.warehouses }, rng, counts);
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
  ];
  for (const [label, value] of lines) console.log(`  ${label}: ${value}`);
}

async function main(): Promise<void> {
  const argv = process.argv;
  if (!argv.includes("--confirm")) throw new Error("Refusing to run without --confirm");
  const apply = argv.includes("--apply");
  const allowRerun = argv.includes("--allow-rerun");

  const connectionString = await resolveDatabaseUrl();
  console.log(`Target: ${describeTarget(connectionString)}`);
  const expected = databaseName(connectionString);
  const supplied = argument("--confirm-database-name") ?? (await ask(`Type the database name (${expected}) to continue: `));
  if (supplied !== expected) throw new Error("Database name confirmation did not match; no change was made");

  process.env.DATABASE_URL = connectionString;
  const prisma = new PrismaService();
  try {
    // Inspect first so a refused apply never reaches the backup prompt.
    const preview = await runDemoData(prisma, { apply: false, allowRerun });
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

    const result = await runDemoData(prisma, { apply: true, allowRerun });
    console.log("Creating demo data through the application services…");
    printCounts("Created:", result.counts);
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
