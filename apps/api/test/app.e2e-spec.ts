/**
 * End-to-end API tests: black-box HTTP against the built API, backed by an
 * embedded PostgreSQL that the Jest global setup starts and seeds.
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

async function login(email: string, password = "Northstar123!"): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

describe("Northstar API (e2e)", () => {
  it("answers the public health check", async () => {
    const result = await call("GET", "/health");
    expect(result.status).toBe(200);
    expect(result.json.database).toBe("up");
  });

  it("rejects unauthenticated requests", async () => {
    const result = await call("GET", "/products");
    expect(result.status).toBe(401);
  });

  it("rejects a wrong password", async () => {
    const result = await call("POST", "/auth/login", { email: "ana.alvarez@northstar.ph", password: "wrong-password" });
    expect(result.status).toBe(401);
  });

  it("scopes branch reads to the user's assignments", async () => {
    const token = await login("ana.alvarez@northstar.ph");
    const result = await call("GET", "/branches", undefined, token);
    expect(result.status).toBe(200);
    expect(result.json as unknown as unknown[]).toHaveLength(2);
  });

  it("enforces permissions (purchasing officer cannot read audit logs)", async () => {
    const token = await login("ana.alvarez@northstar.ph");
    const result = await call("GET", "/audit-logs", undefined, token);
    expect(result.status).toBe(403);
  });

  it("lists seeded users for an administrator", async () => {
    const token = await login("paolo.lim@northstar.ph");
    const result = await call("GET", "/users", undefined, token);
    expect(result.status).toBe(200);
    expect(result.json as unknown as unknown[]).toHaveLength(11);
  });

  it("runs procure-to-stock: create, approve, receive and increase stock idempotently", async () => {
    const token = await login("paolo.lim@northstar.ph");

    const suppliers = await call("GET", "/suppliers", undefined, token);
    const branches = await call("GET", "/branches", undefined, token);
    const products = await call("GET", "/products", undefined, token);
    const mnl = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find(
      (branch) => branch.code === "MNL"
    )!;
    const warehouse = mnl.warehouses[0];
    const supplier = (suppliers.json as unknown as { id: string }[])[0];
    const product = (products.json.items as unknown as { id: string; sku: string }[])[0];

    const created = await call(
      "POST",
      "/purchase-orders",
      { supplierId: supplier.id, warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 2, unitCost: 100 }] },
      token
    );
    expect(created.status).toBe(201);
    expect(created.json.status).toBe("Draft");
    const poId = created.json.id as string;
    const poItemId = (created.json.items as unknown as { id: string }[])[0].id;

    expect((await call("POST", `/purchase-orders/${poId}/submit`, {}, token)).status).toBe(201);
    const approver = await login("ben.tan@northstar.ph");
    const approved = await call("POST", `/purchase-orders/${poId}/approve`, {}, approver);
    expect(approved.status).toBe(201);
    expect(approved.json.status).toBe("Approved");

    const beforeResponse = await call("GET", `/inventory/balances?warehouse=${warehouse.code}`, undefined, token);
    const before =
      (beforeResponse.json.items as unknown as { product: { id: string }; onHand: number }[]).find(
        (entry) => entry.product.id === product.id
      )?.onHand ?? 0;

    const key = `e2e-${Date.now()}`;
    const receipt = await call(
      "POST",
      `/purchase-orders/${poId}/receipts`,
      { idempotencyKey: key, lines: [{ poItemId, received: 2, accepted: 2, rejected: 0, damaged: 0 }] },
      token
    );
    expect(receipt.status).toBe(201);

    const afterResponse = await call("GET", `/inventory/balances?warehouse=${warehouse.code}`, undefined, token);
    const after =
      (afterResponse.json.items as unknown as { product: { id: string }; onHand: number }[]).find(
        (entry) => entry.product.id === product.id
      )?.onHand ?? 0;
    expect(after).toBe(before + 2);

    const retry = await call(
      "POST",
      `/purchase-orders/${poId}/receipts`,
      { idempotencyKey: key, lines: [{ poItemId, received: 2, accepted: 2, rejected: 0, damaged: 0 }] },
      token
    );
    expect(retry.json.duplicate).toBe(true);

    const afterRetryResponse = await call("GET", `/inventory/balances?warehouse=${warehouse.code}`, undefined, token);
    const afterRetry =
      (afterRetryResponse.json.items as unknown as { product: { id: string }; onHand: number }[]).find(
        (entry) => entry.product.id === product.id
      )?.onHand ?? 0;
    expect(afterRetry).toBe(after);

    const movements = await call("GET", "/inventory/movements?type=Receipt", undefined, token);
    expect((movements.json.total as number) > 0).toBe(true);
  });

  it("runs order-to-cash: create, confirm reserves, dispatch deducts and invoices", async () => {
    const token = await login("paolo.lim@northstar.ph");

    const branches = await call("GET", "/branches", undefined, token);
    const products = await call("GET", "/products", undefined, token);
    const customers = await call("GET", "/customers", undefined, token);
    const mnl = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find(
      (branch) => branch.code === "MNL"
    )!;
    const warehouse = mnl.warehouses[0];
    const product = (products.json.items as unknown as { id: string; sku: string }[]).find((entry) => entry.sku === "LOG-M185")!;
    const customer = (customers.json as unknown as { id: string }[])[0];

    const balanceNow = async () => {
      const response = await call("GET", `/inventory/balances?warehouse=${warehouse.code}`, undefined, token);
      const entry = (response.json.items as unknown as { product: { id: string }; onHand: number; reserved: number }[]).find(
        (row) => row.product.id === product.id
      );
      return { onHand: entry?.onHand ?? 0, reserved: entry?.reserved ?? 0 };
    };
    const before = await balanceNow();

    const created = await call(
      "POST",
      "/sales-orders",
      { customerId: customer.id, warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 5, unitPrice: 1490 }] },
      token
    );
    expect(created.status).toBe(201);
    expect(created.json.status).toBe("Draft");
    const soId = created.json.id as string;
    const soItemId = (created.json.items as unknown as { id: string }[])[0].id;

    const oversized = await call(
      "POST",
      "/sales-orders",
      { customerId: customer.id, warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 99999, unitPrice: 1 }] },
      token
    );
    const confirmOversized = await call("POST", `/sales-orders/${oversized.json.id}/confirm`, {}, token);
    expect(confirmOversized.status).toBe(400);

    const confirmed = await call("POST", `/sales-orders/${soId}/confirm`, {}, token);
    expect(confirmed.status).toBe(201);
    expect(confirmed.json.status).toBe("Confirmed");
    const afterConfirm = await balanceNow();
    expect(afterConfirm.onHand).toBe(before.onHand);
    expect(afterConfirm.reserved).toBe(before.reserved + 5);

    const dispatched = await call(
      "POST",
      `/sales-orders/${soId}/dispatch`,
      { idempotencyKey: `e2e-so-${Date.now()}`, lines: [{ soItemId, quantity: 5 }] },
      token
    );
    expect(dispatched.status).toBe(201);
    expect(dispatched.json.status).toBe("Fulfilled");
    expect(typeof dispatched.json.invoiceNumber).toBe("string");

    const afterDispatch = await balanceNow();
    expect(afterDispatch.onHand).toBe(before.onHand - 5);
    expect(afterDispatch.reserved).toBe(before.reserved);

    const invoices = await call("GET", "/invoices", undefined, token);
    const invoice = (invoices.json.items as unknown as { number: string; salesOrder: { number: string } | null }[]).find(
      (entry) => entry.number === dispatched.json.invoiceNumber
    );
    expect(invoice?.salesOrder?.number).toBe(created.json.number);
  });
});

export {};
