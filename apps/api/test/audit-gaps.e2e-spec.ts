/**
 * Audit-trail corrections: stock-count line saves are audited, a lockout is a
 * denial, and transfer approval carries the transfer number.
 * Black-box HTTP against the built API + embedded PostgreSQL from global setup.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";

interface Json {
  [key: string]: unknown;
}

interface AuditRow {
  id: string;
  action: string;
  entityId: string | null;
  outcome: string;
  actor: string;
  branch: string | null;
  metadata: Record<string, unknown> | null;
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

async function login(email: string, password = "Northstar123!"): Promise<{ status: number; token?: string }> {
  const result = await call("POST", "/auth/login", { email, password });
  return { status: result.status, token: result.json.accessToken as string | undefined };
}

async function auditRows(token: string, query: string): Promise<AuditRow[]> {
  const result = await call("GET", `/audit-logs?${query}`, undefined, token);
  expect(result.status).toBe(200);
  return result.json.items as unknown as AuditRow[];
}

describe("Audit gaps (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let admin: string;
  let manager: string;
  let mnl: { id: string; code: string };
  let qc: { id: string; code: string };
  let productId: string;

  beforeAll(async () => {
    admin = (await login("paolo.lim@northstar.ph")).token!;
    manager = (await login("ben.tan@northstar.ph")).token!;
    const branches = await call("GET", "/branches", undefined, admin);
    const list = branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[];
    mnl = list.find((entry) => entry.code === "MNL")!.warehouses[0];
    qc = list.find((entry) => entry.code === "QC")!.warehouses[0];
    const products = await call("GET", "/products?search=LOG-M185", undefined, admin);
    productId = (products.json.items as unknown as { id: string; sku: string }[]).find((entry) => entry.sku === "LOG-M185")!.id;
  });

  afterAll(async () => {
    await prisma.user.updateMany({
      where: { email: "grace.uy@northstar.ph" },
      data: { failedLoginCount: 0, lockedUntil: null },
    });
    await prisma.$disconnect();
  });

  it("audits a stock-count line save once, with branch and without per-line quantities", async () => {
    const created = await call("POST", "/stock-counts", { warehouseId: mnl.id, notes: "Audit gap test" }, admin);
    expect(created.status).toBe(201);
    const countId = created.json.id as string;
    const number = created.json.number as string;
    const items = created.json.items as unknown as { id: string; system: number }[];

    const quantities = [424242, 535353];
    const lines = items.slice(0, 2).map((item, index) => ({ itemId: item.id, countedQuantity: quantities[index] }));
    expect((await call("PATCH", `/stock-counts/${countId}`, { lines }, admin)).status).toBe(200);

    const rows = (await auditRows(admin, `action=stock_count.lines_saved&pageSize=100`)).filter(
      (row) => row.entityId === countId
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].branch).toBe("MNL");
    expect(rows[0].metadata).toEqual({ number, lines: 2 });
    const serialized = JSON.stringify(rows[0].metadata);
    for (const quantity of quantities) expect(serialized).not.toContain(String(quantity));
  });

  it("records a lockout as a denial", async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await login("grace.uy@northstar.ph", `wrong-${attempt}-${Date.now()}`)).status).toBe(401);
    }
    const rows = (await auditRows(admin, `action=auth.account_locked&outcome=Denied&pageSize=100`)).filter(
      (row) => row.actor === "grace.uy@northstar.ph"
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].outcome).toBe("Denied");
    expect(rows[0].metadata).toEqual({ failedCount: 5 });
  });

  it("includes the transfer number in the approval audit", async () => {
    const created = await call("POST", "/transfers", {
      fromWarehouseId: mnl.id,
      toWarehouseId: qc.id,
      lines: [{ productId, quantity: 1 }],
    }, admin);
    expect(created.status).toBe(201);
    const transferId = created.json.id as string;
    const number = created.json.number as string;
    expect((await call("POST", `/transfers/${transferId}/approve`, {}, manager)).status).toBe(201);

    const rows = (await auditRows(admin, `action=transfer.approved&pageSize=100`)).filter(
      (row) => row.entityId === transferId
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].metadata).toEqual({ number });
  });
});

export {};
