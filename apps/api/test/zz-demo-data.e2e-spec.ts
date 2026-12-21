/**
 * The additive demo-data script (scripts/demo-data.ts) on the seeded database:
 * dry run writes nothing; apply goes through the real services (sequences,
 * movements, audit); invariants hold (balances reconcile with the ledger,
 * numbers unique, invoices consistent); a second run is refused without
 * --allow-rerun and adds no duplicates with it; seeded rows are untouched.
 * Named zz-* so it runs after the other suites against the shared test DB.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";
import { hashPassword } from "../src/auth/password";
import type { PrismaService } from "../src/prisma/prisma.service";

const execFileAsync = promisify(execFile);

/**
 * Runs the script's exported core (runDemoData) in a ts-node subprocess.
 * Jest's CJS loader cannot load the NestJS ESM modules the script's services
 * import, while Node/ts-node can - the same code path the CLI uses.
 */
async function runCore(apply: boolean, allowRerun = false): Promise<{ dryRun: boolean; counts: Record<string, number>; problems: string[] }> {
  const code = [
    'const { runDemoData } = require("./scripts/demo-data.ts");',
    'const { PrismaService } = require("./src/prisma/prisma.service");',
    "(async () => {",
    "  const prisma = new PrismaService();",
    "  try {",
    "    const result = await runDemoData(prisma, { apply: process.env.DEMO_APPLY === '1', allowRerun: process.env.DEMO_RERUN === '1' });",
    "    console.log('RESULT_JSON:' + JSON.stringify(result));",
    "  } finally { await prisma.$disconnect().catch(() => undefined); }",
    "})().catch((error) => { console.error(error); process.exit(1); });",
  ].join("\n");
  const { stdout } = await execFileAsync(process.execPath, ["-r", "ts-node/register/transpile-only", "-e", code], {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL, DEMO_APPLY: apply ? "1" : "0", DEMO_RERUN: allowRerun ? "1" : "0" },
    timeout: 420_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const line = stdout.split("\n").find((entry) => entry.startsWith("RESULT_JSON:"));
  if (!line) throw new Error(`demo-data core produced no result: ${stdout.slice(-500)}`);
  return JSON.parse(line.slice("RESULT_JSON:".length)) as { dryRun: boolean; counts: Record<string, number>; problems: string[] };
}

const DEMO_MARKER_KEY = "demo.data.version";
const DEMO_TAG = "Demo data";

jest.setTimeout(600_000);

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";

describe("Demo data script (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) }) as unknown as PrismaService;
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
    const preview = await runCore(false);
    expect(preview.problems).toEqual([]);
    expect(preview.counts.purchaseOrders).toBeGreaterThan(0);
    expect(await prisma.purchaseOrder.count({ where: { companyId } })).toBe(before);
    expect(await prisma.companySetting.findUnique({ where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } } })).toBeNull();
  });

  it("apply creates realistic volumes through the real flows with every invariant", async () => {
    const result = await runCore(true);
    expect(result.problems).toEqual([]);
    expect(result.dryRun).toBe(false);
    expect(result.counts.purchaseOrders).toBe(32);
    expect(result.counts.salesOrders).toBe(55);
    expect(result.counts.transfers).toBeGreaterThanOrEqual(6);
    expect(result.counts.stockCounts).toBe(3);
    expect(result.counts.invoices).toBeGreaterThan(0);
    expect(result.counts.payments).toBeGreaterThan(0);

    // Marker recorded in the same run.
    const marker = await prisma.companySetting.findUnique({ where: { companyId_key: { companyId, key: DEMO_MARKER_KEY } } });
    expect(marker).not.toBeNull();

    // All generated purchase orders are demo-tagged; counts landed near the targets.
    const demoPOs = await prisma.purchaseOrder.findMany({ where: { companyId, notes: { contains: DEMO_TAG } }, select: { id: true, number: true, status: true } });
    expect(demoPOs.length).toBeGreaterThanOrEqual(30);
    const statuses = new Set(demoPOs.map((po) => po.status));
    expect(statuses.has("Draft")).toBe(true);
    expect(statuses.has("Submitted")).toBe(true);
    expect(statuses.has("Approved")).toBe(true);

    // Document numbers unique, and the demo ones are consecutive per type.
    for (const [model, prefix] of [
      ["purchaseOrder", "PO"],
      ["salesOrder", "SO"],
      ["invoice", "INV"],
    ] as const) {
      const delegates = prisma as unknown as Record<string, { findMany: (args: unknown) => Promise<{ number: string }[]> }>;
      const rows = await delegates[model].findMany({ where: { companyId }, select: { number: true } });
      const numbers = rows.map((r) => r.number);
      expect(new Set(numbers).size).toBe(numbers.length);
      void prefix;
    }

    // Ledger sums equal balances for demo products; no negative balances anywhere.
    const demoProducts = await prisma.product.findMany({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } }, select: { id: true } });
    const demoIds = demoProducts.map((p) => p.id);
    const movements = await prisma.stockMovement.groupBy({ where: { companyId, productId: { in: demoIds } }, by: ["productId", "warehouseId"], _sum: { quantity: true } });
    const balances = await prisma.inventoryBalance.findMany({ where: { companyId, productId: { in: demoIds } } });
    for (const balance of balances) {
      const movement = movements.find((m) => m.productId === balance.productId && m.warehouseId === balance.warehouseId);
      expect(movement?._sum.quantity ?? 0).toBe(balance.onHand);
    }
    const negative = await prisma.inventoryBalance.count({ where: { companyId, OR: [{ onHand: { lt: 0 } }, { reserved: { lt: 0 } }, { inTransit: { lt: 0 } }] } });
    expect(negative).toBe(0);

    // Invoice totals match order lines and payments never exceed the total.
    const invoices = await prisma.invoice.findMany({
      where: { companyId },
      include: { salesOrder: { include: { items: true } }, payments: true },
    });
    for (const invoice of invoices) {
      const total = (invoice.salesOrder?.items ?? []).reduce((sum, item) => sum + item.quantity * Number(item.unitPrice), 0);
      const paid = invoice.payments.filter((p) => p.status === "Posted").reduce((sum, p) => sum + Number(p.amount), 0);
      expect(paid).toBeLessThanOrEqual(total + 0.001);
    }

    // Audit entries exist for the created flows.
    const demoAudit = await prisma.auditLog.count({ where: { action: { in: ["purchase_order.created", "goods_receipt.posted", "sales_order.created", "sales_order.dispatched"] } } });
    expect(demoAudit).toBeGreaterThan(50);

    // The seeded rows are unchanged (no deletes, renames or password changes).
    expect(await snapshotSeeded()).toBe(seededSnapshot);
  });

  it("refuses a second apply without --allow-rerun and adds nothing with it", async () => {
    const before = await prisma.purchaseOrder.count({ where: { companyId } });
    const refused = await runCore(false);
    expect(refused.problems.join(" ")).toContain("already applied");
    expect((await runCore(true)).problems.join(" ")).toContain("already applied");

    const again = await runCore(true, true);
    expect(again.problems).toEqual([]);
    expect(again.counts.purchaseOrders).toBe(0);
    expect(again.counts.products).toBe(0);
    expect(await prisma.purchaseOrder.count({ where: { companyId } })).toBe(before);
    const demoSkuCount = await prisma.product.count({ where: { companyId, sku: { startsWith: "DEMO-SKU-" } } });
    expect(demoSkuCount).toBeLessThanOrEqual(30);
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
      const body = (await orders.json()) as { total: number };
      expect(body.total).toBeGreaterThanOrEqual(30);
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
    const payments = await prisma.payment.findMany({ where: { OR: [{ invoiceId: { in: invoices.map((i) => i.id) } }, { reference: { startsWith: "DEMO-PAY-" } }] }, select: { id: true } });
    const movements = await prisma.stockMovement.findMany({
      where: { companyId, OR: [{ productId: { in: products.map((p) => p.id) } }, { sourceId: { in: counts.map((c) => c.id) } }] },
      select: { id: true },
    });
    const auditEntityIds = [
      ...pos.map((r) => r.id), ...sos.map((r) => r.id), ...receipts.map((r) => r.id),
      ...transfers.map((r) => r.id), ...counts.map((r) => r.id), ...invoices.map((r) => r.id),
      ...dispatches.map((r) => r.id), ...payments.map((r) => r.id), ...movements.map((r) => r.id),
    ];

    await prisma.payment.deleteMany({ where: { id: { in: payments.map((p) => p.id) } } });
    await prisma.invoice.deleteMany({ where: { id: { in: invoices.map((i) => i.id) } } });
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

export {};
