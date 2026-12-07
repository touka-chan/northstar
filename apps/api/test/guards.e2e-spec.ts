/**
 * Wave 1 guards (BL-001, BL-002): self-approval and inactive master data.
 * Each posting path is exercised through the HTTP API.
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

describe("Wave 1 guards (e2e)", () => {
  let token: string;
  let mnlWarehouse: { id: string; code: string };
  let qcWarehouse: { id: string; code: string };
  let mnlBranch: string;
  let productId: string;
  const stamp = Date.now();

  beforeAll(async () => {
    token = await login();
    const branches = await call("GET", "/branches", undefined, token);
    const list = branches.json as unknown as { id: string; code: string; warehouses: { id: string; code: string }[] }[];
    const mnl = list.find((entry) => entry.code === "MNL")!;
    const qc = list.find((entry) => entry.code === "QC")!;
    mnlWarehouse = mnl.warehouses[0];
    qcWarehouse = qc.warehouses[0];
    mnlBranch = mnl.id;
    const products = await call("GET", "/products", undefined, token);
    productId = (products.json.items as unknown as { id: string }[])[0].id;
  });

  it("BL-002: rejects an inactive supplier when creating a PO", async () => {
    const supplier = await call("POST", "/suppliers", { code: `SUP-${stamp}`, name: "Inactive Supplier" }, token);
    expect(supplier.status).toBe(201);
    await call("PATCH", `/suppliers/${supplier.json.id}`, { status: "Inactive" }, token);

    const po = await call("POST", "/purchase-orders", {
      supplierId: supplier.json.id,
      warehouseId: mnlWarehouse.id,
      lines: [{ productId, quantity: 1, unitCost: 1 }],
    }, token);
    expect(po.status).toBe(400);
    expect(String(po.json.message)).toContain("inactive");
  });

  it("BL-002: rejects an inactive customer when creating a sales order", async () => {
    const customer = await call("POST", "/customers", { code: `CUS-${stamp}`, name: "Inactive Customer" }, token);
    expect(customer.status).toBe(201);
    await call("PATCH", `/customers/${customer.json.id}`, { status: "Inactive" }, token);

    const so = await call("POST", "/sales-orders", {
      customerId: customer.json.id,
      warehouseId: mnlWarehouse.id,
      lines: [{ productId, quantity: 1, unitPrice: 1 }],
    }, token);
    expect(so.status).toBe(400);
    expect(String(so.json.message)).toContain("inactive");
  });

  it("BL-002: rejects an inactive product on stock adjustment", async () => {
    const product = await call("POST", "/products", { sku: `INACT-${stamp}`, name: "Inactive Product", sellingPrice: 1 }, token);
    expect(product.status).toBe(201);
    await call("PATCH", `/products/${product.json.id}`, { status: "Inactive" }, token);

    const adjustment = await call("POST", "/inventory/adjustments", {
      productId: product.json.id,
      warehouseId: mnlWarehouse.id,
      type: "increase",
      quantity: 1,
      reason: "Guard test",
    }, token);
    expect(adjustment.status).toBe(400);
    expect(String(adjustment.json.message)).toContain("inactive");
  });

  it("BL-002: rejects an inactive product on a quotation", async () => {
    const product = await call("POST", "/products", { sku: `INACT-Q-${stamp}`, name: "Inactive Quote Product", sellingPrice: 1 }, token);
    await call("PATCH", `/products/${product.json.id}`, { status: "Inactive" }, token);
    const customers = await call("GET", "/customers", undefined, token);
    const customerId = (customers.json as unknown as { id: string }[])[0].id;

    const quotation = await call("POST", "/quotations", {
      customerId,
      branchId: mnlBranch,
      lines: [{ productId: product.json.id, quantity: 1, unitPrice: 1 }],
    }, token);
    expect(quotation.status).toBe(400);
    expect(String(quotation.json.message)).toContain("inactive");
  });

  it("BL-001: a requester cannot approve their own purchase order", async () => {
    const suppliers = await call("GET", "/suppliers", undefined, token);
    const po = await call("POST", "/purchase-orders", {
      supplierId: (suppliers.json as unknown as { id: string }[])[0].id,
      warehouseId: mnlWarehouse.id,
      lines: [{ productId, quantity: 1, unitCost: 1 }],
    }, token);
    expect(po.status).toBe(201);
    await call("POST", `/purchase-orders/${po.json.id}/submit`, {}, token);

    const approve = await call("POST", `/purchase-orders/${po.json.id}/approve`, {}, token);
    expect(approve.status).toBe(403);
    expect(String(approve.json.message)).toContain("cannot approve your own");
  });

  it("BL-001: a requester cannot approve their own transfer", async () => {
    const transfer = await call("POST", "/transfers", {
      fromWarehouseId: mnlWarehouse.id,
      toWarehouseId: qcWarehouse.id,
      lines: [{ productId, quantity: 1 }],
    }, token);
    expect(transfer.status).toBe(201);

    const approve = await call("POST", `/transfers/${transfer.json.id}/approve`, {}, token);
    expect(approve.status).toBe(403);
    expect(String(approve.json.message)).toContain("cannot approve your own");
  });
});

export {};
