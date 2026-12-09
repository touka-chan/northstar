/**
 * BL-003 and BL-002 (branch/warehouse) guards: database CHECK constraints and
 * clean 4xx responses from the services. Uses the embedded test database.
 */
import pg from "pg";

const CONNECTION =
  process.env.TEST_DATABASE_URL ?? "postgresql://northstar:northstar@localhost:5434/northstar_test";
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

async function login(): Promise<string> {
  const result = await call("POST", "/auth/login", { email: "paolo.lim@northstar.ph", password: "Northstar123!" });
  return result.json.accessToken as string;
}

describe("balance invariants (e2e)", () => {
  let db: pg.Client;
  let token: string;
  let balance: { id: string; product: { id: string }; warehouse: { id: string } };

  beforeAll(async () => {
    db = new pg.Client({ connectionString: CONNECTION });
    await db.connect();
    token = await login();
    const balances = await call("GET", "/inventory/balances?warehouse=MNL-MAIN", undefined, token);
    balance = (balances.json.items as unknown as { id: string; product: { id: string }; warehouse: { id: string } }[])[0];
  });

  afterAll(async () => {
    await db.end();
  });

  it("rejects negative on-hand at the database level", async () => {
    await expect(
      db.query('UPDATE "InventoryBalance" SET "onHand" = -1 WHERE id = $1', [balance.id])
    ).rejects.toThrow(/inventory_balance_on_hand_nonnegative/);
  });

  it("rejects negative reserved at the database level", async () => {
    await expect(
      db.query('UPDATE "InventoryBalance" SET "reserved" = -1 WHERE id = $1', [balance.id])
    ).rejects.toThrow(/inventory_balance_reserved_nonnegative/);
  });

  it("rejects negative in-transit at the database level", async () => {
    await expect(
      db.query('UPDATE "InventoryBalance" SET "inTransit" = -1 WHERE id = $1', [balance.id])
    ).rejects.toThrow(/inventory_balance_in_transit_nonnegative/);
  });

  it("returns a clean 400 (not 500) for an adjustment that would go negative", async () => {
    const result = await call("POST", "/inventory/adjustments", {
      productId: balance.product.id,
      warehouseId: balance.warehouse.id,
      type: "decrease",
      quantity: 999_999,
      reason: "Invariant test",
    }, token);
    expect(result.status).toBe(400);
  });

  it("rejects postings into an inactive warehouse", async () => {
    try {
      await db.query('UPDATE "Warehouse" SET status = $1 WHERE id = $2', ["Inactive", balance.warehouse.id]);
      const result = await call("POST", "/inventory/adjustments", {
        productId: balance.product.id,
        warehouseId: balance.warehouse.id,
        type: "increase",
        quantity: 1,
        reason: "Inactive warehouse test",
      }, token);
      expect(result.status).toBe(400);
      expect(String(result.json.message)).toContain("inactive");
    } finally {
      await db.query('UPDATE "Warehouse" SET status = $1 WHERE id = $2', ["Active", balance.warehouse.id]);
    }
  });

  it("rejects postings into an inactive branch", async () => {
    const branch = await db.query('SELECT "branchId" FROM "Warehouse" WHERE id = $1', [balance.warehouse.id]);
    const branchId = branch.rows[0].branchId as string;
    try {
      await db.query('UPDATE "Branch" SET status = $1 WHERE id = $2', ["Inactive", branchId]);
      const result = await call("POST", "/inventory/adjustments", {
        productId: balance.product.id,
        warehouseId: balance.warehouse.id,
        type: "increase",
        quantity: 1,
        reason: "Inactive branch test",
      }, token);
      expect(result.status).toBe(400);
      expect(String(result.json.message)).toContain("inactive");
    } finally {
      await db.query('UPDATE "Branch" SET status = $1 WHERE id = $2', ["Active", branchId]);
    }
  });
});

export {};
