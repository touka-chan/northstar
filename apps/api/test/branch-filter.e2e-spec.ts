/**
 * The optional `branch` filter on branch-owned list endpoints (session 1:
 * inventory balances/movements, purchase orders, sales orders, invoices,
 * payments). It may only NARROW: a company-wide user gets that branch's rows,
 * a scoped user asking for a branch it is not assigned to gets 403, no filter
 * is unchanged, and an unknown/malformed value is a 400, never a 500.
 * Read-only against the shared seeded database.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";

jest.setTimeout(300_000);

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";

interface Json {
  [key: string]: unknown;
}

async function call(method: string, url: string, body?: unknown, token?: string): Promise<{ status: number; json: Json }> {
  const response = await fetch(BASE + url, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {
    json = {};
  }
  return { status: response.status, json };
}

async function login(email: string): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password: "Northstar123!" });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

const items = (json: Json): Record<string, unknown>[] => json.items as Record<string, unknown>[];

describe("Branch filter on list endpoints (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let admin: string;
  let scoped: string;
  let companyId = "";
  let mnlId = "";
  let qcId = "";

  beforeAll(async () => {
    admin = await login("paolo.lim@northstar.ph");
    scoped = await login("ben.tan@northstar.ph"); // Branch Manager, assigned to MNL only
    const adminUser = await prisma.user.findUniqueOrThrow({ where: { email: "paolo.lim@northstar.ph" } });
    companyId = adminUser.companyId;
    mnlId = (await prisma.branch.findFirstOrThrow({ where: { companyId, code: "MNL" } })).id;
    qcId = (await prisma.branch.findFirstOrThrow({ where: { companyId, code: "QC" } })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("inventory balances: narrows by the warehouse branch", async () => {
    const unfiltered = await call("GET", "/inventory/balances?pageSize=100", undefined, admin);
    expect(unfiltered.status).toBe(200);
    const expected = await prisma.inventoryBalance.count({ where: { companyId, warehouse: { branchId: mnlId } } });
    expect(expected).toBeGreaterThan(0);

    const filtered = await call("GET", "/inventory/balances?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expected);
    for (const row of items(filtered.json)) expect(String((row.warehouse as { code: string }).code)).toMatch(/^MNL-/);
    expect(expected).toBeLessThan(unfiltered.json.total as number);

    // Scoped user: another branch is 403, its own branch works.
    expect((await call("GET", "/inventory/balances?branch=QC", undefined, scoped)).status).toBe(403);
    const own = await call("GET", "/inventory/balances?branch=MNL", undefined, scoped);
    expect(own.status).toBe(200);
    for (const row of items(own.json)) expect(String((row.warehouse as { code: string }).code)).toMatch(/^MNL-/);

    expect((await call("GET", "/inventory/balances?branch=NOPE", undefined, admin)).status).toBe(400);
    expect((await call("GET", "/inventory/balances?branch=%40%40%40", undefined, admin)).status).toBe(400);
  });

  it("inventory movements: narrows by the warehouse branch", async () => {
    const expected = await prisma.stockMovement.count({ where: { companyId, warehouse: { branchId: mnlId } } });
    expect(expected).toBeGreaterThan(0);
    const filtered = await call("GET", "/inventory/movements?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expected);
    for (const row of items(filtered.json)) expect(String((row.warehouse as { code: string }).code)).toMatch(/^MNL-/);
    expect((await call("GET", "/inventory/movements?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/inventory/movements?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("purchase orders: narrows by the order's branch", async () => {
    const unfiltered = await call("GET", "/purchase-orders?pageSize=100", undefined, admin);
    expect(unfiltered.status).toBe(200);
    const expectedRows = await prisma.purchaseOrder.findMany({ where: { companyId, branchId: mnlId }, select: { number: true } });
    expect(expectedRows.length).toBeGreaterThan(0);

    const filtered = await call("GET", "/purchase-orders?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expectedRows.length);
    const allowed = new Set(expectedRows.map((row) => row.number));
    for (const row of items(filtered.json)) expect(allowed.has(String(row.number))).toBe(true);
    expect(expectedRows.length).toBeLessThan(unfiltered.json.total as number);

    expect((await call("GET", "/purchase-orders?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/purchase-orders?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("sales orders: narrows by the order's branch", async () => {
    const expectedRows = await prisma.salesOrder.findMany({ where: { companyId, branchId: mnlId }, select: { number: true } });
    expect(expectedRows.length).toBeGreaterThan(0);
    const filtered = await call("GET", "/sales-orders?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expectedRows.length);
    const allowed = new Set(expectedRows.map((row) => row.number));
    for (const row of items(filtered.json)) expect(allowed.has(String(row.number))).toBe(true);
    expect((await call("GET", "/sales-orders?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/sales-orders?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("invoices: narrows by the invoice's branch", async () => {
    const expected = await prisma.invoice.count({ where: { companyId, branchId: mnlId } });
    expect(expected).toBeGreaterThan(0);
    const filtered = await call("GET", "/invoices?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expected);
    for (const row of items(filtered.json)) expect((row.branch as { code: string }).code).toBe("MNL");
    expect((await call("GET", "/invoices?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/invoices?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("payments: narrows through the invoice's branch", async () => {
    const expectedRows = await prisma.payment.findMany({ where: { invoice: { branchId: mnlId } }, select: { number: true } });
    expect(expectedRows.length).toBeGreaterThan(0);
    const filtered = await call("GET", "/payments?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expectedRows.length);
    const allowed = new Set(expectedRows.map((row) => row.number));
    for (const row of items(filtered.json)) expect(allowed.has(String(row.number))).toBe(true);
    expect((await call("GET", "/payments?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/payments?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("goods receipts: narrows by the warehouse branch", async () => {
    const expected = await prisma.goodsReceipt.count({ where: { companyId, warehouse: { branchId: mnlId } } });
    const filtered = await call("GET", "/goods-receipts?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expected);
    for (const row of items(filtered.json)) expect(String((row.warehouse as { code: string }).code)).toMatch(/^MNL-/);
    expect((await call("GET", "/goods-receipts?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/goods-receipts?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("transfers: matches either the source or the destination branch", async () => {
    const mnlToQc = await prisma.transfer.findFirstOrThrow({
      where: { fromWarehouse: { branchId: mnlId }, toWarehouse: { branchId: qcId } },
      select: { number: true },
    });
    const numbers = async (code: string): Promise<string[]> => {
      const response = await call("GET", `/transfers?pageSize=100&branch=${code}`, undefined, admin);
      expect(response.status).toBe(200);
      return items(response.json).map((row) => String(row.number));
    };
    expect(await numbers("MNL")).toContain(mnlToQc.number);
    expect(await numbers("QC")).toContain(mnlToQc.number);
    expect(await numbers("CV")).not.toContain(mnlToQc.number);

    expect((await call("GET", "/transfers?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/transfers?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("stock counts: narrows by the warehouse branch", async () => {
    const expected = await prisma.stockCount.count({ where: { companyId, warehouse: { branchId: mnlId } } });
    const filtered = await call("GET", "/stock-counts?branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect((filtered.json as unknown as unknown[]).length).toBe(expected);
    expect((await call("GET", "/stock-counts?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/stock-counts?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("quotations: narrows by the quotation's branch", async () => {
    const expectedRows = await prisma.quotation.findMany({ where: { companyId, branchId: mnlId }, select: { number: true } });
    expect(expectedRows.length).toBeGreaterThan(0);
    const filtered = await call("GET", "/quotations?pageSize=100&branch=MNL", undefined, admin);
    expect(filtered.status).toBe(200);
    expect(filtered.json.total).toBe(expectedRows.length);
    const allowed = new Set(expectedRows.map((row) => row.number));
    for (const row of items(filtered.json)) expect(allowed.has(String(row.number))).toBe(true);
    expect((await call("GET", "/quotations?branch=QC", undefined, scoped)).status).toBe(403);
    expect((await call("GET", "/quotations?branch=NOPE", undefined, admin)).status).toBe(400);
  });

  it("no filter is unchanged: it returns everything the caller may see", async () => {
    // Company-wide: every row of the company, exactly as before the filter existed.
    expect((await call("GET", "/inventory/balances?pageSize=100", undefined, admin)).json.total).toBe(
      await prisma.inventoryBalance.count({ where: { companyId } })
    );
    expect((await call("GET", "/purchase-orders?pageSize=100", undefined, admin)).json.total).toBe(
      await prisma.purchaseOrder.count({ where: { companyId } })
    );
    expect((await call("GET", "/invoices?pageSize=100", undefined, admin)).json.total).toBe(
      await prisma.invoice.count({ where: { companyId } })
    );
    // Scoped user without a filter: still limited to the assigned branches.
    const balances = await call("GET", "/inventory/balances?pageSize=100", undefined, scoped);
    expect(balances.status).toBe(200);
    for (const row of items(balances.json)) expect(String((row.warehouse as { code: string }).code)).toMatch(/^MNL-/);
    void qcId;
  });
});

export {};
