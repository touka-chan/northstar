/*
 * Over-receipt tolerance: black-box HTTP against the built API + embedded
 * PostgreSQL from global setup. Follows the style of flows.e2e-spec.ts.
 */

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

async function login(email = "paolo.lim@northstar.ph"): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password: "Northstar123!" });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

async function balanceOf(token: string, warehouse: string, sku: string): Promise<number> {
  const response = await call("GET", `/inventory/balances?warehouse=${warehouse}`, undefined, token);
  const rows = response.json.items as unknown as { product: { sku: string }; onHand: number }[];
  return rows.find((entry) => entry.product.sku === sku)?.onHand ?? 0;
}

const uniqueKey = () => `ort-${Date.now()}-${Math.random().toString(36).slice(2)}`;

describe("Over-receipt tolerance (e2e)", () => {
  let token: string;
  let approver: string;
  let warehouse: { id: string; code: string };
  let supplierId: string;
  let product: { id: string; sku: string };

  beforeAll(async () => {
    token = await login();
    approver = await login("ben.tan@northstar.ph");
    const branches = await call("GET", "/branches", undefined, token);
    const mnl = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find(
      (entry) => entry.code === "MNL"
    )!;
    warehouse = mnl.warehouses[0];
    supplierId = ((await call("GET", "/suppliers", undefined, token)).json as unknown as { id: string }[])[0].id;
    const products = await call("GET", "/products?search=KB-USB-001", undefined, token);
    product = ((products.json.items as unknown as { id: string; sku: string }[]).find(
      (entry) => entry.sku === "KB-USB-001"
    ))!;
  });

  afterAll(async () => {
    await call("PATCH", "/settings", { stock: { overReceiptTolerancePct: 0 } }, token);
  });

  async function setTolerance(pct: number) {
    const result = await call("PATCH", "/settings", { stock: { overReceiptTolerancePct: pct } }, token);
    expect(result.status).toBe(200);
  }

  async function approvedPo(quantity: number) {
    const created = await call(
      "POST",
      "/purchase-orders",
      { supplierId, warehouseId: warehouse.id, lines: [{ productId: product.id, quantity, unitCost: 10 }] },
      token
    );
    expect(created.status).toBe(201);
    const poId = created.json.id as string;
    expect((await call("POST", `/purchase-orders/${poId}/submit`, {}, token)).status).toBe(201);
    expect((await call("POST", `/purchase-orders/${poId}/approve`, {}, approver)).status).toBe(201);
    return { poId, poItemId: (created.json.items as unknown as { id: string }[])[0].id };
  }

  function receipt(poId: string, poItemId: string, received: number) {
    return call(
      "POST",
      `/purchase-orders/${poId}/receipts`,
      { idempotencyKey: uniqueKey(), lines: [{ poItemId, received, accepted: received, rejected: 0, damaged: 0 }] },
      token
    );
  }

  it("rejects over-receipt when the tolerance is 0", async () => {
    await setTolerance(0);
    const { poId, poItemId } = await approvedPo(10);
    expect((await receipt(poId, poItemId, 11)).status).toBe(400);
  });

  it("accepts 10% over-receipt, updates stock and closes the purchase order", async () => {
    await setTolerance(10);
    const before = await balanceOf(token, warehouse.code, product.sku);
    const { poId, poItemId } = await approvedPo(10);

    const posted = await receipt(poId, poItemId, 11);
    expect(posted.status).toBe(201);
    expect(posted.json.purchaseOrderStatus).toBe("Received");
    expect(await balanceOf(token, warehouse.code, product.sku)).toBe(before + 11);

    const po = await call("GET", `/purchase-orders/${poId}`, undefined, token);
    expect(po.status).toBe(200);
    expect(po.json.status).toBe("Received");
  });

  it("rejects more than 10% over-receipt and names the allowed maximum", async () => {
    await setTolerance(10);
    const { poId, poItemId } = await approvedPo(10);

    const result = await receipt(poId, poItemId, 12);
    expect(result.status).toBe(400);
    const message = String(result.json.message ?? "");
    expect(message).toContain("11");
    expect(message).toContain("maximum");
  });
});

export {};
