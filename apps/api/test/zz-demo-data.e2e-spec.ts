/**
 * The additive demo-data script (scripts/demo-data.ts): dry run writes
 * nothing; apply goes through the real services (sequences, movements,
 * audit); invariants hold (balances reconcile with the ledger, numbers
 * unique, invoices consistent); a second run is refused without
 * --allow-rerun and adds no duplicates with it; seeded rows are untouched.
 * Under latency: the default 5 s transaction timeout is too short for the
 * remote database and the demo client's TX_OPTIONS are inherited by
 * $transaction. A killed run resumes with --allow-rerun without duplicating.
 * Named zz-* so it runs after the other suites against the shared test DB.
 */
import { execFile, execSync, spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { TEST_DATABASE_URL } from "./env";
import { hashPassword } from "../src/auth/password";
import type { PrismaService } from "../src/prisma/prisma.service";

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(__dirname, "..");
const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";
const RUN = `${Date.now()}`;
const LATENCY_DB = `demo_latency_${RUN}`;
const RESUME_DB = `demo_resume_${RUN}`;

jest.setTimeout(900_000);

const urlFor = (database: string): string => {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  return url.toString();
};

interface CoreOptions {
  apply: boolean;
  allowRerun?: boolean;
  topUp?: boolean;
  targets?: Record<string, number>;
  /** Adds this many ms before every real SQL round trip (wraps the pg pool). */
  delayMs?: number;
}

/**
 * Inline program for a subprocess: builds the client and calls the script's
 * exported core (runDemoData). Jest's CJS loader cannot load the NestJS ESM
 * modules the script's services import, while Node/ts-node can - the same
 * code path the CLI uses.
 */
function coreCode(): string {
  return `
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const { runDemoData, TX_OPTIONS } = require("./scripts/demo-data.ts");

(async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const delayMs = Number(process.env.DEMO_DELAY_MS || 0);
  if (delayMs > 0) {
    // Simulate a high-latency remote database at the driver level: every real
    // SQL round trip waits delayMs, for pooled queries and transaction clients.
    const pause = () => new Promise((resolve) => setTimeout(resolve, delayMs));
    const originalQuery = pool.query.bind(pool);
    pool.query = (...args) => pause().then(() => originalQuery(...args));
    const originalConnect = pool.connect.bind(pool);
    const patched = new WeakSet();
    const patch = (client) => {
      if (!client || patched.has(client)) return;
      patched.add(client);
      const query = client.query.bind(client);
      client.query = (...a) => pause().then(() => query(...a));
    };
    pool.connect = (...args) => {
      const last = args[args.length - 1];
      if (typeof last === "function") {
        return originalConnect(...args.slice(0, -1), (error, client, done) => {
          patch(client);
          last(error, client, done);
        });
      }
      return originalConnect(...args).then((client) => {
        patch(client);
        return client;
      });
    };
  }
  const client = new PrismaClient({ adapter: new PrismaPg(pool), transactionOptions: TX_OPTIONS });
  try {
    const result = await runDemoData(client, {
      apply: process.env.DEMO_APPLY === "1",
      allowRerun: process.env.DEMO_RERUN === "1",
      topUp: process.env.DEMO_TOPUP === "1",
      targets: process.env.DEMO_TARGETS ? JSON.parse(process.env.DEMO_TARGETS) : undefined,
    });
    console.log("RESULT_JSON:" + JSON.stringify(result));
  } finally { await client.$disconnect().catch(() => undefined); }
})().catch((error) => { console.error("CORE_ERROR:" + error.message); process.exit(1); });`;
}

function coreEnv(databaseUrl: string, options: CoreOptions): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DATABASE_URL: databaseUrl,
    DEMO_APPLY: options.apply ? "1" : "0",
    DEMO_RERUN: options.allowRerun ? "1" : "0",
    DEMO_TOPUP: options.topUp ? "1" : "0",
    ...(options.targets ? { DEMO_TARGETS: JSON.stringify(options.targets) } : {}),
    ...(options.delayMs ? { DEMO_DELAY_MS: String(options.delayMs) } : {}),
  };
}

async function runCore(
  databaseUrl: string,
  options: CoreOptions
): Promise<{ dryRun: boolean; counts: Record<string, number>; problems: string[] }> {
  try {
    const { stdout } = await execFileAsync(process.execPath, ["-r", "ts-node/register/transpile-only", "-e", coreCode()], {
      cwd: ROOT,
      env: coreEnv(databaseUrl, options),
      timeout: 600_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    const line = stdout.split("\n").find((entry) => entry.startsWith("RESULT_JSON:"));
    if (!line) throw new Error(`demo-data core produced no result: ${stdout.slice(-500)}`);
    return JSON.parse(line.slice("RESULT_JSON:".length)) as { dryRun: boolean; counts: Record<string, number>; problems: string[] };
  } catch (error) {
    const failure = error as { stderr?: string; message: string };
    throw new Error(`${failure.message}\n${failure.stderr ?? ""}`.trim());
  }
}

const DEMO_MARKER_KEY = "demo.data.version";
const DEMO_TAG = "Demo data";

async function createDatabase(name: string): Promise<void> {
  const server = new Client({ connectionString: urlFor("postgres") });
  await server.connect();
  try {
    await server.query(`CREATE DATABASE "${name}"`);
  } finally {
    await server.end();
  }
}

async function dropDatabase(name: string): Promise<void> {
  const server = new Client({ connectionString: urlFor("postgres") });
  await server.connect();
  try {
    await server.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await server.end();
  }
}

function migrateAndSeed(database: string): void {
  const env = { ...process.env, DATABASE_URL: urlFor(database) };
  execSync("npx prisma migrate deploy", { cwd: ROOT, env, stdio: "pipe" });
  execSync("npx ts-node prisma/seed.ts", { cwd: ROOT, env, stdio: "pipe" });
}

const connect = (database: string): PrismaClient =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString: urlFor(database) }) });

describe("Demo data script (e2e)", () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }),
  }) as unknown as PrismaService;
  let companyId = "";
  let seededSnapshot = "";

  async function snapshotSeeded(): Promise<string> {
    const [users, products, suppliers, customers] = await Promise.all([
      prisma.user.findMany({ select: { id: true, email: true, passwordHash: true, status: true }, orderBy: { email: "asc" } }),
      prisma.product.findMany({ where: { sku: { not: { startsWith: "DEMO-SKU-" } } }, select: { id: true, sku: true, name: true, status: true }, orderBy: { sku: "asc" } }),
      prisma.supplier.findMany({ where: { code: { not: { startsWith: "DEMO-SUP-" } } }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
      prisma.customer.findMany({ where: { code: { not: { startsWith: "DEMO-CUS-" } } }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    ]);
    return JSON.stringify({ users, products, suppliers, customers });
  }

  beforeAll(async () => {
    const company = await prisma.company.findFirstOrThrow({ select: { id: true } });
    companyId = company.id;
    seededSnapshot = await snapshotSeeded();
  });

  it("dry run writes nothing", async () => {
    const before = await prisma.purchaseOrder.count({ where: { companyId } });
    const preview = await runCore(TEST_DATABASE_URL, { apply: false });
    expect(preview.problems).toEqual([]);
    expect(preview.counts.purchaseOrders).toBeGreaterThan(0);
    expect(await prisma.purchaseOrder.count({ where: { companyId } })).toBe(before);
    expect(await prisma.companySetting.findUnique({ where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } } })).toBeNull();
  });

  it("apply creates realistic volumes through the real flows with every invariant", async () => {
    const result = await runCore(TEST_DATABASE_URL, { apply: true });
    expect(result.problems).toEqual([]);
    expect(result.dryRun).toBe(false);
    expect(result.counts.purchaseOrders).toBe(32);
    expect(result.counts.salesOrders).toBe(55);
    expect(result.counts.transfers).toBeGreaterThanOrEqual(6);
    expect(result.counts.stockCounts).toBe(3);
    expect(result.counts.invoices).toBeGreaterThan(0);
    expect(result.counts.payments).toBeGreaterThan(0);

    const marker = await prisma.companySetting.findUnique({ where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } } });
    expect(marker).not.toBeNull();

    const demoPOs = await prisma.purchaseOrder.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true, number: true, status: true } });
    expect(demoPOs.length).toBeGreaterThanOrEqual(30);
    const statuses = new Set(demoPOs.map((po) => po.status));
    expect(statuses.has("Draft")).toBe(true);
    expect(statuses.has("Submitted")).toBe(true);
    expect(statuses.has("Approved")).toBe(true);

    for (const model of ["purchaseOrder", "salesOrder", "invoice"] as const) {
      const delegates = prisma as unknown as Record<string, { findMany: (args: unknown) => Promise<{ number: string }[]> }>;
      const rows = await delegates[model].findMany({ where: { companyId }, select: { number: true } });
      const numbers = rows.map((r) => r.number);
      expect(new Set(numbers).size).toBe(numbers.length);
    }

    const demoProducts = await prisma.product.findMany({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } }, select: { id: true } });
    const demoIds = demoProducts.map((p) => p.id);
    const movements = await prisma.stockMovement.groupBy({ where: { companyId, productId: { in: demoIds } }, by: ["productId", "warehouseId"], _sum: { quantity: true } });
    const balances = await prisma.inventoryBalance.findMany({ where: { companyId, productId: { in: demoIds } } });
    for (const balance of balances) {
      const movement = movements.find((m) => m.productId === balance.productId && m.warehouseId === balance.warehouseId);
      expect(movement?._sum.quantity ?? 0).toBe(balance.onHand);
    }
    expect(await prisma.inventoryBalance.count({ where: { companyId, OR: [{ onHand: { lt: 0 } }, { reserved: { lt: 0 } }, { inTransit: { lt: 0 } }] } })).toBe(0);

    const invoices = await prisma.invoice.findMany({ where: { companyId }, include: { salesOrder: { include: { items: true } }, payments: true } });
    for (const invoice of invoices) {
      const total = (invoice.salesOrder?.items ?? []).reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
      const paid = invoice.payments.filter((p) => p.status === "Posted").reduce((sum, p) => sum + Number(p.amount), 0);
      expect(paid).toBeLessThanOrEqual(total + 0.001);
    }

    expect(await prisma.auditLog.count({ where: { action: { in: ["purchase_order.created", "goods_receipt.posted", "sales_order.created", "sales_order.dispatched"] } } })).toBeGreaterThan(50);
    expect(await snapshotSeeded()).toBe(seededSnapshot);
  });

  it("top-up stocks the branches and brings the sales side to life, idempotently", async () => {
    const before = {
      invoices: await prisma.invoice.count({ where: { companyId } }),
      payments: await prisma.payment.count({ where: { companyId } }),
    };
    const topUp = await runCore(TEST_DATABASE_URL, { apply: true, topUp: true });
    expect(topUp.problems).toEqual([]);
    expect(topUp.counts.purchaseOrders).toBeGreaterThan(0);

    // Mix targets: at most 20% of the demo sales orders stay Draft, with a
    // realistic spread across the other statuses.
    const orders = await prisma.salesOrder.findMany({ where: { companyId, notes: { startsWith: `${DEMO_TAG} #` } }, select: { status: true } });
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.filter((order) => order.status === "Draft").length).toBeLessThanOrEqual(Math.floor(orders.length * 0.2));
    expect(orders.filter((order) => ["Confirmed", "Partially Fulfilled"].includes(order.status)).length).toBeGreaterThan(0);
    expect(orders.filter((order) => order.status === "Fulfilled").length).toBeGreaterThan(0);

    expect(await prisma.invoice.count({ where: { companyId } })).toBeGreaterThan(before.invoices);
    expect(await prisma.payment.count({ where: { companyId } })).toBeGreaterThan(before.payments);
    expect(await prisma.quotation.count({ where: { companyId, notes: { startsWith: DEMO_TAG } } })).toBeGreaterThanOrEqual(8);
    const quotations = await prisma.quotation.findMany({ where: { companyId, notes: { startsWith: DEMO_TAG } }, select: { status: true } });
    expect(new Set(quotations.map((entry) => entry.status)).size).toBeGreaterThan(1);

    // Invariants after the top-up.
    const products = await prisma.product.findMany({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } }, select: { id: true } });
    const movements = await prisma.stockMovement.groupBy({ where: { productId: { in: products.map((p) => p.id) } }, by: ["productId", "warehouseId"], _sum: { quantity: true } });
    for (const balance of await prisma.inventoryBalance.findMany({ where: { productId: { in: products.map((p) => p.id) } } })) {
      const movement = movements.find((m) => m.productId === balance.productId && m.warehouseId === balance.warehouseId);
      expect(movement?._sum.quantity ?? 0).toBe(balance.onHand);
    }
    expect(await prisma.inventoryBalance.count({ where: { companyId, OR: [{ onHand: { lt: 0 } }, { reserved: { lt: 0 } }, { inTransit: { lt: 0 } }] } })).toBe(0);
    const numbers = await prisma.salesOrder.findMany({ select: { number: true } });
    expect(new Set(numbers.map((n) => n.number)).size).toBe(numbers.length);
    const invoices = await prisma.invoice.findMany({ where: { companyId }, include: { salesOrder: { include: { items: true } }, payments: true } });
    for (const invoice of invoices) {
      const total = (invoice.salesOrder?.items ?? []).reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
      const paid = invoice.payments.filter((p) => p.status === "Posted").reduce((sum, p) => sum + Number(p.amount), 0);
      expect(paid).toBeLessThanOrEqual(total + 0.001);
    }

    // A second top-up adds nothing (same notes, same idempotency keys).
    const snapshot = {
      pos: await prisma.purchaseOrder.count({ where: { companyId } }),
      invoices: await prisma.invoice.count({ where: { companyId } }),
      payments: await prisma.payment.count({ where: { companyId } }),
      quotations: await prisma.quotation.count({ where: { companyId } }),
    };
    const again = await runCore(TEST_DATABASE_URL, { apply: true, topUp: true });
    expect(again.problems).toEqual([]);
    expect(again.counts.purchaseOrders).toBe(0);
    expect(again.counts.payments).toBe(0);
    expect(again.counts.quotations).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { companyId } })).toBe(snapshot.pos);
    expect(await prisma.invoice.count({ where: { companyId } })).toBe(snapshot.invoices);
    expect(await prisma.payment.count({ where: { companyId } })).toBe(snapshot.payments);
    expect(await prisma.quotation.count({ where: { companyId } })).toBe(snapshot.quotations);
    expect(await snapshotSeeded()).toBe(seededSnapshot);
  });

  it("refuses a second apply without --allow-rerun and adds nothing with it", async () => {
    const before = await prisma.purchaseOrder.count({ where: { companyId } });
    expect((await runCore(TEST_DATABASE_URL, { apply: false })).problems.join(" ")).toContain("already applied");
    expect((await runCore(TEST_DATABASE_URL, { apply: true })).problems.join(" ")).toContain("already applied");

    const again = await runCore(TEST_DATABASE_URL, { apply: true, allowRerun: true });
    expect(again.problems).toEqual([]);
    expect(again.counts.purchaseOrders).toBe(0);
    expect(again.counts.products).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { companyId } })).toBe(before);
    expect(await prisma.product.count({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } } })).toBeLessThanOrEqual(30);
  });

  it("the demo viewer can read the populated data and still cannot write", async () => {
    const role = await prisma.role.findFirstOrThrow({ where: { name: "Demo Viewer", companyId } });
    const branches = await prisma.branch.findMany({ where: { companyId }, select: { id: true } });
    const email = `demo.populated.${Date.now()}@northstar.ph`;
    const password = randomBytes(18).toString("base64url");
    const viewer = await prisma.user.create({
      data: {
        companyId,
        email,
        passwordHash: await hashPassword(password),
        roles: { create: [{ roleId: role.id }] },
        branchAccess: { create: branches.map((b) => ({ branchId: b.id })) },
      },
    });
    try {
      const login = await fetch(`${BASE}/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      expect(login.status).toBe(201);
      const token = ((await login.json()) as { accessToken: string }).accessToken;
      const headers = { authorization: `Bearer ${token}` };
      const orders = await fetch(`${BASE}/purchase-orders?pageSize=5`, { headers });
      expect(orders.status).toBe(200);
      expect(((await orders.json()) as { total: number }).total).toBeGreaterThanOrEqual(30);
      const write = await fetch(`${BASE}/branches`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ code: "DMOPOP", name: "Nope" }),
      });
      expect(write.status).toBe(403);
    } finally {
      await prisma.auditLog.deleteMany({ where: { actorId: viewer.id } });
      await prisma.user.delete({ where: { id: viewer.id } }).catch(() => undefined);
    }
  });

  afterAll(async () => {
    // Remove everything the apply created so later suites in the same shared
    // database see the original seed (FK order: children before parents).
    const [pos, sos, receipts, transfers, counts, products, suppliers, customers] = await Promise.all([
      prisma.purchaseOrder.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true } }),
      prisma.salesOrder.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true } }),
      prisma.goodsReceipt.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true } }),
      prisma.transfer.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true } }),
      prisma.stockCount.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true } }),
      prisma.product.findMany({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } }, select: { id: true } }),
      prisma.supplier.findMany({ where: { companyId, code: { startsWith: "DEMO-SUP-" } }, select: { id: true } }),
      prisma.customer.findMany({ where: { companyId, code: { startsWith: "DEMO-CUS-" } }, select: { id: true } }),
    ]);
    const invoices = await prisma.invoice.findMany({ where: { companyId, salesOrderId: { in: sos.map((s) => s.id) } }, select: { id: true } });
    const dispatches = await prisma.salesDispatch.findMany({ where: { companyId, salesOrderId: { in: sos.map((s) => s.id) } }, select: { id: true } });
    const payments = await prisma.payment.findMany({ where: { OR: [{ invoiceId: { in: invoices.map((i) => i.id) } }, { reference: { startsWith: "DEMO-PAY-" } }, { reference: { startsWith: "DEMO-TOPUP-PAY-" } }] }, select: { id: true } });
    const quotations = await prisma.quotation.findMany({ where: { companyId, notes: { startsWith: DEMO_TAG } }, select: { id: true } });
    const movements = await prisma.stockMovement.findMany({
      where: { companyId, OR: [{ productId: { in: products.map((p) => p.id) } }, { sourceId: { in: counts.map((c) => c.id) } }] },
      select: { id: true },
    });
    const auditEntityIds = [
      ...pos.map((r) => r.id), ...sos.map((r) => r.id), ...receipts.map((r) => r.id),
      ...transfers.map((r) => r.id), ...counts.map((r) => r.id), ...invoices.map((r) => r.id),
      ...dispatches.map((r) => r.id), ...payments.map((r) => r.id), ...movements.map((r) => r.id),
      ...quotations.map((r) => r.id),
    ];

    await prisma.payment.deleteMany({ where: { id: { in: payments.map((p) => p.id) } } });
    await prisma.invoice.deleteMany({ where: { id: { in: invoices.map((i) => i.id) } } });
    await prisma.quotationItem.deleteMany({ where: { quotationId: { in: quotations.map((q) => q.id) } } });
    await prisma.quotation.deleteMany({ where: { id: { in: quotations.map((q) => q.id) } } });
    await prisma.salesDispatch.deleteMany({ where: { id: { in: dispatches.map((d) => d.id) } } });
    await prisma.salesOrderItem.deleteMany({ where: { salesOrderId: { in: sos.map((s) => s.id) } } });
    await prisma.salesOrder.deleteMany({ where: { id: { in: sos.map((s) => s.id) } } });
    await prisma.stockCountItem.deleteMany({ where: { stockCountId: { in: counts.map((c) => c.id) } } });
    await prisma.stockCount.deleteMany({ where: { id: { in: counts.map((c) => c.id) } } });
    await prisma.transferItem.deleteMany({ where: { transferId: { in: transfers.map((t) => t.id) } } });
    await prisma.transfer.deleteMany({ where: { id: { in: transfers.map((t) => t.id) } } });
    await prisma.goodsReceiptItem.deleteMany({ where: { goodsReceiptId: { in: receipts.map((r) => r.id) } } });
    await prisma.goodsReceipt.deleteMany({ where: { id: { in: receipts.map((r) => r.id) } } });
    await prisma.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: { in: pos.map((p) => p.id) } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: pos.map((p) => p.id) } } });
    await prisma.stockMovement.deleteMany({ where: { id: { in: movements.map((m) => m.id) } } });
    await prisma.inventoryBalance.deleteMany({ where: { companyId, productId: { in: products.map((p) => p.id) } } });
    await prisma.auditLog.deleteMany({ where: { entityId: { in: auditEntityIds } } });
    await prisma.product.deleteMany({ where: { id: { in: products.map((p) => p.id) } } });
    await prisma.supplier.deleteMany({ where: { id: { in: suppliers.map((s) => s.id) } } });
    await prisma.customer.deleteMany({ where: { id: { in: customers.map((c) => c.id) } } });
    await prisma.companySetting.deleteMany({ where: { companyId, key: DEMO_MARKER_KEY } });
    await prisma.$disconnect();
  });
});

describe("Demo data script under latency and after a killed run", () => {
  const clientOf = new Map<string, PrismaClient>();
  const prismaFor = (database: string): PrismaClient => {
    if (!clientOf.has(database)) clientOf.set(database, connect(database));
    return clientOf.get(database)!;
  };

  beforeAll(async () => {
    for (const database of [LATENCY_DB, RESUME_DB]) {
      await createDatabase(database);
      migrateAndSeed(database);
    }
  });

  afterAll(async () => {
    for (const client of clientOf.values()) await client.$disconnect();
    await dropDatabase(LATENCY_DB);
    await dropDatabase(RESUME_DB);
  });

  it("the demo client's transaction options are inherited, the defaults are too short", async () => {
    const code = `
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { TX_OPTIONS } = require("./scripts/demo-data.ts");
(async () => {
  const url = process.env.DATABASE_URL;
  const make = (options) => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }), ...options });
  let legacyError = "none";
  const legacy = make({});
  try {
    await legacy.$transaction(async (tx) => {
      await tx.$queryRaw\`SELECT 1 AS one FROM (SELECT pg_sleep(5.5)) AS slow\`;
      await tx.company.findFirst();
    });
  } catch (error) { legacyError = error.message.replace(/\\s+/g, " "); }
  await legacy.$disconnect();
  const withOptions = await make({ transactionOptions: TX_OPTIONS }).$transaction(async (tx) => {
    await tx.$queryRaw\`SELECT 1 AS one FROM (SELECT pg_sleep(5.5)) AS slow\`;
    await tx.company.findFirst();
    return "completed";
  });
  console.log("LEGACY_ERROR:" + legacyError.slice(0, 200));
  console.log("WITH_OPTIONS:" + withOptions);
})().catch((error) => { console.error(error); process.exit(1); });`;
    const { stdout } = await execFileAsync(process.execPath, ["-r", "ts-node/register/transpile-only", "-e", code], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: urlFor(LATENCY_DB) },
      timeout: 300_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    const legacy = stdout.split("\n").find((line) => line.startsWith("LEGACY_ERROR:")) ?? "";
    expect(legacy).toMatch(/timeout|Transaction API error/i);
    expect(stdout).toContain("WITH_OPTIONS:completed");
  });

  it("completes a reduced plan under 150 ms per query latency", async () => {
    const result = await runCore(urlFor(LATENCY_DB), {
      apply: true,
      // Above the seeded counts (10/6/6) so the DEMO master sets are not empty.
      targets: { products: 12, suppliers: 8, customers: 8, purchaseOrders: 3, salesOrders: 2, transfers: 1, stockCounts: 1, adjustments: 1 },
      delayMs: 150,
    });
    expect(result.problems).toEqual([]);
    expect(result.counts.purchaseOrders).toBe(3);
    expect(await prismaFor(LATENCY_DB).companySetting.findFirst({ where: { key: DEMO_MARKER_KEY } })).not.toBeNull();
  });

  it("a killed run resumes with --allow-rerun without duplicates and keeps the invariants", async () => {
    const database = RESUME_DB;
    const prisma = prismaFor(database);
    const targets = { products: 12, suppliers: 8, customers: 8, purchaseOrders: 6, salesOrders: 4, transfers: 2, stockCounts: 2, adjustments: 2 };
    const seededBefore = JSON.stringify(await prisma.user.findMany({ select: { id: true, passwordHash: true, status: true }, orderBy: { email: "asc" } }));

    // Kill the process once a few purchase orders exist: exactly what a lost
    // connection or Ctrl+C does to the apply.
    const child: ChildProcess = spawn(process.execPath, ["-r", "ts-node/register/transpile-only", "-e", coreCode()], {
      cwd: ROOT,
      env: coreEnv(urlFor(database), { apply: true, targets }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let childOutput = "";
    child.stdout?.on("data", (chunk: Buffer) => (childOutput += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (childOutput += chunk.toString()));
    const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));
    const deadline = Date.now() + 180_000;
    for (;;) {
      const demoPOs = await prisma.purchaseOrder.count({ where: { notes: { contains: DEMO_TAG } } });
      if (demoPOs >= 2) break;
      if (child.exitCode !== null) throw new Error(`the killed run exited early:\n${childOutput.slice(-1500)}`);
      if (Date.now() > deadline) {
        child.kill();
        await exited;
        throw new Error(`the killed run never created demo purchase orders:\n${childOutput.slice(-1500)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    child.kill();
    await exited;

    expect(await prisma.purchaseOrder.count({ where: { notes: { contains: DEMO_TAG } } })).toBeGreaterThan(0);
    expect(await prisma.companySetting.findFirst({ where: { key: DEMO_MARKER_KEY } })).toBeNull();

    const resumed = await runCore(urlFor(database), { apply: true, allowRerun: true, targets });
    expect(resumed.problems).toEqual([]);

    // No duplicates: each demo note appears at most once per document type.
    for (const model of ["purchaseOrder", "salesOrder", "transfer", "stockCount"] as const) {
      const delegates = prisma as unknown as Record<string, { groupBy: (args: unknown) => Promise<{ notes: string | null; _count: { _all: number } }[]> }>;
      const groups = await delegates[model].groupBy({ by: ["notes"], where: { notes: { contains: DEMO_TAG } }, _count: { _all: true } });
      expect(groups.filter((g) => g._count._all > 1)).toEqual([]);
    }

    // Invariants: unique numbers, ledger equals balances, nothing negative.
    const numbers = (await prisma.purchaseOrder.findMany({ select: { number: true } })).map((r) => r.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    const products = await prisma.product.findMany({ where: { sku: { startsWith: "DEMO-SKU-" } }, select: { id: true } });
    const movements = await prisma.stockMovement.groupBy({ by: ["productId", "warehouseId"], where: { productId: { in: products.map((p) => p.id) } }, _sum: { quantity: true } });
    for (const balance of await prisma.inventoryBalance.findMany({ where: { productId: { in: products.map((p) => p.id) } } })) {
      const movement = movements.find((m) => m.productId === balance.productId && m.warehouseId === balance.warehouseId);
      expect(movement?._sum.quantity ?? 0).toBe(balance.onHand);
    }
    expect(await prisma.inventoryBalance.count({ where: { OR: [{ onHand: { lt: 0 } }, { reserved: { lt: 0 } }, { inTransit: { lt: 0 } }] } })).toBe(0);

    // Seeded users untouched and the marker written.
    expect(JSON.stringify(await prisma.user.findMany({ select: { id: true, passwordHash: true, status: true }, orderBy: { email: "asc" } }))).toBe(seededBefore);
    expect(await prisma.companySetting.findFirst({ where: { key: DEMO_MARKER_KEY } })).not.toBeNull();
  });
});

export {};
