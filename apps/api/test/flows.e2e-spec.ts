/**
 * Wave 2 test debt (BL-005 to BL-010): transfers, partial receipts,
 * idempotent retries, concurrent postings, payment limits and duplicate SKUs.
 * Black-box HTTP against the built API + embedded PostgreSQL from global setup.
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

interface Balance {
  product: { id: string; sku: string };
  warehouse: { id: string; code: string };
  onHand: number;
  reserved: number;
  inTransit: number;
}

async function balances(token: string, warehouse: string): Promise<Balance[]> {
  const response = await call("GET", `/inventory/balances?warehouse=${warehouse}`, undefined, token);
  return response.json.items as unknown as Balance[];
}

async function balanceOf(token: string, warehouse: string, sku: string) {
  const rows = await balances(token, warehouse);
  const row = rows.find((entry) => entry.product.sku === sku);
  return { onHand: row?.onHand ?? 0, reserved: row?.reserved ?? 0, inTransit: row?.inTransit ?? 0 };
}

describe("Wave 2 flows (e2e)", () => {
  let token: string;
  let approver = "";
  let mnl: { id: string; code: string };
  let qc: { id: string; code: string };
  let supplierId: string;
  let customerId: string;

  beforeAll(async () => {
    token = await login();
    approver = await login("ben.tan@northstar.ph");
    const branches = await call("GET", "/branches", undefined, token);
    const mnlBranch = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find((entry) => entry.code === "MNL")!;
    const qcBranch = (branches.json as unknown as { code: string; warehouses: { id: string; code: string }[] }[]).find((entry) => entry.code === "QC")!;
    mnl = mnlBranch.warehouses[0];
    qc = qcBranch.warehouses[0];
    supplierId = ((await call("GET", "/suppliers", undefined, token)).json as unknown as { id: string }[])[0].id;
    customerId = ((await call("GET", "/customers", undefined, token)).json as unknown as { id: string }[])[0].id;
  });

  async function productBySku(sku: string) {
    const products = await call("GET", `/products?search=${sku}`, undefined, token);
    const items = products.json.items as unknown as { id: string; sku: string }[];
    return items.find((entry) => entry.sku === sku)!;
  }

  it("BL-005: transfer dispatch, partial receive and in-transit totals keep company stock unchanged", async () => {
    const product = await productBySku("LOG-M185");
    const sourceBefore = await balanceOf(token, mnl.code, product.sku);
    const destBefore = await balanceOf(token, qc.code, product.sku);
    const companyBefore = sourceBefore.onHand + destBefore.onHand;

    const created = await call("POST", "/transfers", {
      fromWarehouseId: mnl.id,
      toWarehouseId: qc.id,
      lines: [{ productId: product.id, quantity: 2 }],
    }, token);
    expect(created.status).toBe(201);
    const transferId = created.json.id as string;

    const approver = await login("ben.tan@northstar.ph");
    expect((await call("POST", `/transfers/${transferId}/approve`, {}, approver)).status).toBe(201);
    const dispatched = await call("POST", `/transfers/${transferId}/dispatch`, { idempotencyKey: `t-disp-${Date.now()}` }, token);
    expect(dispatched.status).toBe(201);
    expect(dispatched.json.status).toBe("In Transit");

    const sourceDuring = await balanceOf(token, mnl.code, product.sku);
    const destDuring = await balanceOf(token, qc.code, product.sku);
    expect(sourceDuring.onHand).toBe(sourceBefore.onHand - 2);
    expect(destDuring.inTransit).toBe(destBefore.inTransit + 2);

    const transfer = await call("GET", `/transfers/${transferId}`, undefined, token);
    const item = (transfer.json.items as unknown as { id: string }[])[0];

    const partial = await call("POST", `/transfers/${transferId}/receive`, {
      idempotencyKey: `t-rcv1-${Date.now()}`,
      lines: [{ transferItemId: item.id, quantity: 1 }],
    }, token);
    expect(partial.status).toBe(201);
    expect(partial.json.status).toBe("Partially Received");
    const destPartial = await balanceOf(token, qc.code, product.sku);
    expect(destPartial.onHand).toBe(destBefore.onHand + 1);
    expect(destPartial.inTransit).toBe(destBefore.inTransit + 1);

    const finalReceive = await call("POST", `/transfers/${transferId}/receive`, {
      idempotencyKey: `t-rcv2-${Date.now()}`,
      lines: [{ transferItemId: item.id, quantity: 1 }],
    }, token);
    expect(finalReceive.status).toBe(201);
    expect(finalReceive.json.status).toBe("Received");

    const sourceAfter = await balanceOf(token, mnl.code, product.sku);
    const destAfter = await balanceOf(token, qc.code, product.sku);
    expect(destAfter.inTransit).toBe(destBefore.inTransit);
    expect(sourceAfter.onHand + destAfter.onHand).toBe(companyBefore);
  });

  it("BL-006: partial goods receipts update the PO and stock in two steps", async () => {
    const product = await productBySku("KB-USB-001");
    const before = await balanceOf(token, mnl.code, product.sku);

    const created = await call("POST", "/purchase-orders", {
      supplierId,
      warehouseId: mnl.id,
      lines: [{ productId: product.id, quantity: 100, unitCost: 10 }],
    }, token);
    const poId = created.json.id as string;
    await call("POST", `/purchase-orders/${poId}/submit`, {}, token);
    await call("POST", `/purchase-orders/${poId}/approve`, {}, approver);
    const poItemId = (created.json.items as unknown as { id: string }[])[0].id;

    const first = await call("POST", `/purchase-orders/${poId}/receipts`, {
      idempotencyKey: `p1-${Date.now()}`,
      lines: [{ poItemId, received: 60, accepted: 60, rejected: 0, damaged: 0 }],
    }, token);
    expect(first.status).toBe(201);
    expect(first.json.purchaseOrderStatus).toBe("Partially Received");
    expect((await balanceOf(token, mnl.code, product.sku)).onHand).toBe(before.onHand + 60);

    const second = await call("POST", `/purchase-orders/${poId}/receipts`, {
      idempotencyKey: `p2-${Date.now()}`,
      lines: [{ poItemId, received: 40, accepted: 40, rejected: 0, damaged: 0 }],
    }, token);
    expect(second.status).toBe(201);
    expect(second.json.purchaseOrderStatus).toBe("Received");
    expect((await balanceOf(token, mnl.code, product.sku)).onHand).toBe(before.onHand + 100);
  });

  it("BL-007: retrying a dispatch with the same key has no second effect", async () => {
    const product = await productBySku("LOG-M185");
    const before = await balanceOf(token, mnl.code, product.sku);

    const created = await call("POST", "/sales-orders", {
      customerId,
      warehouseId: mnl.id,
      lines: [{ productId: product.id, quantity: 1, unitPrice: 100 }],
    }, token);
    const soId = created.json.id as string;
    const soItemId = (created.json.items as unknown as { id: string }[])[0].id;
    await call("POST", `/sales-orders/${soId}/confirm`, {}, token);

    const key = `d-retry-${Date.now()}`;
    const first = await call("POST", `/sales-orders/${soId}/dispatch`, { idempotencyKey: key, lines: [{ soItemId, quantity: 1 }] }, token);
    expect(first.status).toBe(201);
    const retry = await call("POST", `/sales-orders/${soId}/dispatch`, { idempotencyKey: key, lines: [{ soItemId, quantity: 1 }] }, token);
    expect(retry.json.duplicate).toBe(true);

    expect((await balanceOf(token, mnl.code, product.sku)).onHand).toBe(before.onHand - 1);
  });

  it("BL-008a: concurrent receipts against the same PO have one effect", async () => {
    const product = await productBySku("LOG-M185");
    const before = await balanceOf(token, mnl.code, product.sku);

    const created = await call("POST", "/purchase-orders", {
      supplierId,
      warehouseId: mnl.id,
      lines: [{ productId: product.id, quantity: 10, unitCost: 10 }],
    }, token);
    const poId = created.json.id as string;
    await call("POST", `/purchase-orders/${poId}/submit`, {}, token);
    await call("POST", `/purchase-orders/${poId}/approve`, {}, approver);
    const poItemId = (created.json.items as unknown as { id: string }[])[0].id;

    const [a, b] = await Promise.all([
      call("POST", `/purchase-orders/${poId}/receipts`, { idempotencyKey: `c1-${Date.now()}`, lines: [{ poItemId, received: 10, accepted: 10, rejected: 0, damaged: 0 }] }, token),
      call("POST", `/purchase-orders/${poId}/receipts`, { idempotencyKey: `c2-${Date.now()}`, lines: [{ poItemId, received: 10, accepted: 10, rejected: 0, damaged: 0 }] }, token),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 400]);
    expect((await balanceOf(token, mnl.code, product.sku)).onHand).toBe(before.onHand + 10);
  });

  it("BL-008b: concurrent dispatches against the same SO line have one effect", async () => {
    const product = await productBySku("LOG-M185");
    const before = await balanceOf(token, mnl.code, product.sku);

    const created = await call("POST", "/sales-orders", {
      customerId,
      warehouseId: mnl.id,
      lines: [{ productId: product.id, quantity: 5, unitPrice: 100 }],
    }, token);
    const soId = created.json.id as string;
    const soItemId = (created.json.items as unknown as { id: string }[])[0].id;
    await call("POST", `/sales-orders/${soId}/confirm`, {}, token);

    const [a, b] = await Promise.all([
      call("POST", `/sales-orders/${soId}/dispatch`, { idempotencyKey: `cd1-${Date.now()}`, lines: [{ soItemId, quantity: 5 }] }, token),
      call("POST", `/sales-orders/${soId}/dispatch`, { idempotencyKey: `cd2-${Date.now()}`, lines: [{ soItemId, quantity: 5 }] }, token),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 400]);
    expect((await balanceOf(token, mnl.code, product.sku)).onHand).toBe(before.onHand - 5);
  });

  it("BL-009: a payment allocation can never exceed the invoice balance", async () => {
    const invoices = await call("GET", "/invoices", undefined, token);
    const invoice = (invoices.json.items as unknown as { id: string; number: string; balance: number }[]).find((entry) => entry.balance > 0)!;

    const over = await call("POST", `/invoices/${invoice.id}/payments`, {
      amount: invoice.balance + 1,
      method: "Cash",
      reference: "OVER",
    }, token);
    expect(over.status).toBe(400);

    const valid = await call("POST", `/invoices/${invoice.id}/payments`, {
      amount: 1,
      method: "Cash",
      reference: "OK",
    }, token);
    expect(valid.status).toBe(201);
    expect((valid.json.invoice as { balance: number }).balance).toBe(invoice.balance - 1);
  });

  it("BL-010: duplicate SKUs are rejected with 409", async () => {
    const sku = `DUP-${Date.now()}`;
    const first = await call("POST", "/products", { sku, name: "Duplicate One", sellingPrice: 1 }, token);
    expect(first.status).toBe(201);
    const second = await call("POST", "/products", { sku, name: "Duplicate Two", sellingPrice: 1 }, token);
    expect(second.status).toBe(409);
  });
});

export {};
