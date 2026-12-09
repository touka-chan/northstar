/**
 * Concurrency tests: two simultaneous requests must produce one effect, no 500.
 * Covers transfer dispatch/receive, payment allocation and stock-count posting.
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

async function login(email: string): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password: "Northstar123!" });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

const pair = (a: number, b: number) => [a, b].sort();

describe("Concurrent postings (e2e)", () => {
  let admin: string;
  let manager: string;
  let mnl: { id: string; code: string };
  let qc: { id: string; code: string };
  let product: { id: string; sku: string };

  beforeAll(async () => {
    admin = await login("paolo.lim@northstar.ph");
    manager = await login("ben.tan@northstar.ph");
    const branches = await call("GET", "/branches", undefined, admin);
    const list = branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[];
    mnl = list.find((entry) => entry.code === "MNL")!.warehouses[0];
    qc = list.find((entry) => entry.code === "QC")!.warehouses[0];
    const products = await call("GET", "/products?search=LOG-M185", undefined, admin);
    product = (products.json.items as unknown as { id: string; sku: string }[]).find((entry) => entry.sku === "LOG-M185")!;
  });

  const inTransitOf = async (warehouseCode: string) => {
    const balances = await call("GET", `/inventory/balances?warehouse=${warehouseCode}`, undefined, admin);
    const row = (balances.json.items as unknown as { product: { id: string }; inTransit: number }[]).find((entry) => entry.product.id === product.id);
    return row?.inTransit ?? 0;
  };

  async function newTransfer(quantity: number) {
    const created = await call("POST", "/transfers", {
      fromWarehouseId: mnl.id,
      toWarehouseId: qc.id,
      lines: [{ productId: product.id, quantity }],
    }, admin);
    expect(created.status).toBe(201);
    const approved = await call("POST", `/transfers/${created.json.id}/approve`, {}, manager);
    expect(approved.status).toBe(201);
    return created.json.id as string;
  }

  it("transfer dispatch: two simultaneous dispatches have one effect", async () => {
    const id = await newTransfer(2);
    const before = await inTransitOf(qc.code);
    const [a, b] = await Promise.all([
      call("POST", `/transfers/${id}/dispatch`, { idempotencyKey: `cd-a-${Date.now()}` }, admin),
      call("POST", `/transfers/${id}/dispatch`, { idempotencyKey: `cd-b-${Date.now()}` }, admin),
    ]);
    expect(pair(a.status, b.status)).toEqual([201, 400]);
    expect(await inTransitOf(qc.code)).toBe(before + 2);
  });

  it("transfer receive: two simultaneous receives have one effect", async () => {
    const id = await newTransfer(2);
    await call("POST", `/transfers/${id}/dispatch`, { idempotencyKey: `rd-${Date.now()}` }, admin);
    const detail = await call("GET", `/transfers/${id}`, undefined, admin);
    const itemId = (detail.json.items as unknown as { id: string }[])[0].id;

    const [a, b] = await Promise.all([
      call("POST", `/transfers/${id}/receive`, { idempotencyKey: `cr-a-${Date.now()}`, lines: [{ transferItemId: itemId, quantity: 2 }] }, admin),
      call("POST", `/transfers/${id}/receive`, { idempotencyKey: `cr-b-${Date.now()}`, lines: [{ transferItemId: itemId, quantity: 2 }] }, admin),
    ]);
    expect(pair(a.status, b.status)).toEqual([201, 400]);
    const after = await call("GET", `/transfers/${id}`, undefined, admin);
    const item = (after.json.items as unknown as { dispatched: number; received: number }[])[0];
    expect(item.received).toBeLessThanOrEqual(item.dispatched);
  });

  it("payment allocation: two simultaneous payments cannot exceed the balance", async () => {
    const invoices = await call("GET", "/invoices", undefined, admin);
    const invoice = (invoices.json.items as unknown as { id: string; balance: number }[]).find((entry) => entry.balance > 2)!;
    const each = Math.max(1, Math.floor(invoice.balance / 2) + 1);

    const [a, b] = await Promise.all([
      call("POST", `/invoices/${invoice.id}/payments`, { amount: each, method: "Cash", reference: "CONC-A" }, admin),
      call("POST", `/invoices/${invoice.id}/payments`, { amount: each, method: "Cash", reference: "CONC-B" }, admin),
    ]);
    expect(pair(a.status, b.status)).toEqual([201, 400]);

    const after = await call("GET", "/invoices", undefined, admin);
    const updated = (after.json.items as unknown as { id: string; paid: number; total: number }[]).find((entry) => entry.id === invoice.id)!;
    expect(updated.paid).toBeLessThanOrEqual(updated.total);
  });

  it("two different POs receiving at once both succeed with different receipt numbers", async () => {
    const suppliers = await call("GET", "/suppliers", undefined, admin);
    const supplierId = (suppliers.json as unknown as { id: string }[])[0].id;
    const makePo = async () => {
      const po = await call("POST", "/purchase-orders", {
        supplierId,
        warehouseId: mnl.id,
        lines: [{ productId: product.id, quantity: 1, unitCost: 1 }],
      }, admin);
      expect(po.status).toBe(201);
      await call("POST", `/purchase-orders/${po.json.id}/submit`, {}, admin);
      await call("POST", `/purchase-orders/${po.json.id}/approve`, {}, manager);
      return { id: po.json.id as string, itemId: (po.json.items as unknown as { id: string }[])[0].id };
    };
    const po1 = await makePo();
    const po2 = await makePo();

    const [a, b] = await Promise.all([
      call("POST", `/purchase-orders/${po1.id}/receipts`, { lines: [{ poItemId: po1.itemId, received: 1, accepted: 1, rejected: 0, damaged: 0 }] }, admin),
      call("POST", `/purchase-orders/${po2.id}/receipts`, { lines: [{ poItemId: po2.itemId, received: 1, accepted: 1, rejected: 0, damaged: 0 }] }, admin),
    ]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.json.number).not.toBe(b.json.number);
  });

  it("stock count post: two simultaneous posts have one effect", async () => {
    const count = await call("POST", "/stock-counts", { warehouseId: mnl.id, notes: "Concurrency test" }, admin);
    expect(count.status).toBe(201);
    const items = count.json.items as unknown as { id: string; system: number }[];
    const lines = items.map((item, index) => ({
      itemId: item.id,
      countedQuantity: index === 0 ? Math.max(0, item.system - 1) : item.system,
    }));
    await call("PATCH", `/stock-counts/${count.json.id}`, { lines }, admin);
    await call("POST", `/stock-counts/${count.json.id}/approve`, {}, admin);

    const [a, b] = await Promise.all([
      call("POST", `/stock-counts/${count.json.id}/post`, { idempotencyKey: `cp-a-${Date.now()}` }, admin),
      call("POST", `/stock-counts/${count.json.id}/post`, { idempotencyKey: `cp-b-${Date.now()}` }, admin),
    ]);
    expect(pair(a.status, b.status)).toEqual([201, 400]);
  });
});

export {};
