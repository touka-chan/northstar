/**
 * Numbering under concurrency (quotation, payment) and lock order across
 * warehouses (opposite item order must not deadlock).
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
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

describe("Numbering and lock order (e2e)", () => {
  let token: string;
  let customerId: string;
  let branchId: string;
  let warehouseId: string;
  let stockProductIds: string[];

  beforeAll(async () => {
    token = await login();
    const branches = await call("GET", "/branches", undefined, token);
    const mnl = (branches.json as unknown as { id: string; code: string; warehouses: { id: string }[] }[]).find((entry) => entry.code === "MNL")!;
    branchId = mnl.id;
    warehouseId = mnl.warehouses[0].id;
    customerId = ((await call("GET", "/customers", undefined, token)).json as unknown as { id: string }[])[0].id;
    const balances = await call("GET", `/inventory/balances?warehouse=MNL-MAIN`, undefined, token);
    stockProductIds = (balances.json.items as unknown as { product: { id: string } }[])
      .slice(0, 2)
      .map((entry) => entry.product.id);
  });

  it("15 parallel quotation creates all return 201 with unique numbers", async () => {
    const payload = {
      customerId,
      branchId,
      lines: [{ productId: stockProductIds[0], quantity: 1, unitPrice: 1 }],
    };
    const results = await Promise.all(Array.from({ length: 15 }, () => call("POST", "/quotations", payload, token)));
    const statuses = results.map((result) => result.status);
    expect(statuses).toEqual(Array(15).fill(201));
    const numbers = results.map((result) => result.json.number as string);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("15 parallel payments on one invoice all return 201 with unique numbers", async () => {
    const invoices = await call("GET", "/invoices", undefined, token);
    const target = (invoices.json.items as unknown as { id: string; balance: number }[]).find((entry) => entry.balance >= 20);
    expect(target).toBeTruthy();

    const results = await Promise.all(
      Array.from({ length: 15 }, (_, index) =>
        call("POST", `/invoices/${target!.id}/payments`, { amount: 1, method: "Cash", reference: `CONC-${index}` }, token)
      )
    );
    const statuses = results.map((result) => result.status);
    expect(statuses).toEqual(Array(15).fill(201));

    const numbers = results.map((result) => (result.json.payment as { number: string }).number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("15 parallel purchase orders all return 201 with unique numbers", async () => {
    const suppliers = await call("GET", "/suppliers", undefined, token);
    const supplierId = (suppliers.json as unknown as { id: string }[])[0].id;
    const payload = {
      supplierId,
      warehouseId,
      lines: [{ productId: stockProductIds[0], quantity: 1, unitCost: 1 }],
    };
    const results = await Promise.all(Array.from({ length: 15 }, () => call("POST", "/purchase-orders", payload, token)));
    const statuses = results.map((result) => result.status);
    expect(statuses).toEqual(Array(15).fill(201));
    const numbers = results.map((result) => result.json.number as string);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("15 parallel goods receipts on one PO all return 201 with unique numbers", async () => {
    const suppliers = await call("GET", "/suppliers", undefined, token);
    const supplierId = (suppliers.json as unknown as { id: string }[])[0].id;
    const po = await call("POST", "/purchase-orders", {
      supplierId,
      warehouseId,
      lines: [{ productId: stockProductIds[0], quantity: 15, unitCost: 1 }],
    }, token);
    await call("POST", `/purchase-orders/${po.json.id}/submit`, {}, token);
    const approver = (await call("POST", "/auth/login", { email: "ben.tan@northstar.ph", password: "Northstar123!" })).json.accessToken as string;
    await call("POST", `/purchase-orders/${po.json.id}/approve`, {}, approver);
    const itemId = (po.json.items as unknown as { id: string }[])[0].id;

    const results = await Promise.all(
      Array.from({ length: 15 }, () =>
        call("POST", `/purchase-orders/${po.json.id}/receipts`, {
          lines: [{ poItemId: itemId, received: 1, accepted: 1, rejected: 0, damaged: 0 }],
        }, token)
      )
    );
    const statuses = results.map((result) => result.status);
    expect(statuses).toEqual(Array(15).fill(201));
    const numbers = results.map((result) => result.json.number as string);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("15 parallel sales orders all return 201 with unique numbers", async () => {
    const payload = {
      customerId,
      warehouseId,
      lines: [{ productId: stockProductIds[0], quantity: 1, unitPrice: 1 }],
    };
    const results = await Promise.all(Array.from({ length: 15 }, () => call("POST", "/sales-orders", payload, token)));
    const statuses = results.map((result) => result.status);
    expect(statuses).toEqual(Array(15).fill(201));
    const numbers = results.map((result) => result.json.number as string);
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  it("opposite item order across two dispatches does not 500", async () => {
    const [p1, p2] = stockProductIds;
    const soA = await call("POST", "/sales-orders", {
      customerId,
      warehouseId,
      lines: [
        { productId: p1, quantity: 1, unitPrice: 1 },
        { productId: p2, quantity: 1, unitPrice: 1 },
      ],
    }, token);
    const soB = await call("POST", "/sales-orders", {
      customerId,
      warehouseId,
      lines: [
        { productId: p2, quantity: 1, unitPrice: 1 },
        { productId: p1, quantity: 1, unitPrice: 1 },
      ],
    }, token);
    expect(soA.status).toBe(201);
    expect(soB.status).toBe(201);
    await call("POST", `/sales-orders/${soA.json.id}/confirm`, {}, token);
    await call("POST", `/sales-orders/${soB.json.id}/confirm`, {}, token);

    const linesOf = (so: Json) =>
      (so.items as unknown as { id: string }[]).map((item) => ({ soItemId: item.id, quantity: 1 }));

    const [a, b] = await Promise.all([
      call("POST", `/sales-orders/${soA.json.id}/dispatch`, { idempotencyKey: `lock-a-${Date.now()}`, lines: linesOf(soA.json) }, token),
      call("POST", `/sales-orders/${soB.json.id}/dispatch`, { idempotencyKey: `lock-b-${Date.now()}`, lines: linesOf(soB.json) }, token),
    ]);
    expect(a.status).not.toBe(500);
    expect(b.status).not.toBe(500);
    expect([a.status, b.status].every((status) => status === 201 || (status >= 400 && status < 500))).toBe(true);
  });
});

export {};
