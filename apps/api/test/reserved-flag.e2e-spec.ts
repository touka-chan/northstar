/**
 * BL-003 policy: an adjustment may drop on-hand below reserved. The response
 * lists every open order holding a reservation and the total shortage, and an
 * audit entry is written.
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

async function login(): Promise<string> {
  const result = await call("POST", "/auth/login", { email: "paolo.lim@northstar.ph", password: "Northstar123!" });
  return result.json.accessToken as string;
}

describe("reserved vs on-hand flag (e2e)", () => {
  it("lists open reserving orders and the shortage, and audits it", async () => {
    const token = await login();

    const branches = await call("GET", "/branches", undefined, token);
    const mnl = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find((entry) => entry.code === "MNL")!;
    const warehouse = mnl.warehouses[0];

    const products = await call("GET", "/products?search=LOG-M185", undefined, token);
    const product = (products.json.items as unknown as { id: string; sku: string }[]).find((entry) => entry.sku === "LOG-M185")!;
    const customers = await call("GET", "/customers", undefined, token);
    const customerId = (customers.json as unknown as { id: string }[])[0].id;

    const so = await call("POST", "/sales-orders", {
      customerId,
      warehouseId: warehouse.id,
      lines: [{ productId: product.id, quantity: 5, unitPrice: 100 }],
    }, token);
    expect(so.status).toBe(201);
    const confirm = await call("POST", `/sales-orders/${so.json.id}/confirm`, {}, token);
    expect(confirm.status).toBe(201);

    const balances = await call("GET", `/inventory/balances?warehouse=${warehouse.code}`, undefined, token);
    const balance = (balances.json.items as unknown as { product: { id: string; sku: string }; warehouse: { id: string }; onHand: number; reserved: number }[])
      .find((entry) => entry.product.id === product.id)!;
    expect(balance.reserved).toBeGreaterThan(0);

    const decrease = balance.onHand - balance.reserved + 1;
    const adjustment = await call("POST", "/inventory/adjustments", {
      productId: product.id,
      warehouseId: warehouse.id,
      type: "decrease",
      quantity: decrease,
      reason: "Drop below reserved (test)",
    }, token);
    expect(adjustment.status).toBe(201);
    expect(adjustment.json.shortage).toBe(1);
    expect((adjustment.json.affectedOrders as { number: string }[]).map((order) => order.number)).toContain(so.json.number);

    const audits = await call("GET", "/audit-logs?action=inventory.below_reserved", undefined, token);
    expect(audits.status).toBe(200);
    expect((audits.json.total as number)).toBeGreaterThanOrEqual(1);

    // Restore the balance and release the reservation for the following suites.
    await call("POST", "/inventory/adjustments", {
      productId: product.id,
      warehouseId: warehouse.id,
      type: "increase",
      quantity: decrease,
      reason: "Restore after test",
    }, token);
    await call("POST", `/sales-orders/${so.json.id}/cancel`, {}, token);
  });
});

export {};
