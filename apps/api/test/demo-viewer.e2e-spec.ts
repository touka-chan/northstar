/**
 * The read-only Demo Viewer role: every mutating endpoint and every sensitive
 * read is denied, business reads are allowed, and the shared demo account
 * cannot change its own password. Black-box HTTP against the built API +
 * embedded PostgreSQL from global setup.
 */
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";
import { hashPassword } from "../src/auth/password";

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

async function login(email: string, password: string): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

/** Must match prisma/seed.ts and the demo_viewer_role migration. */
const DEMO_PERMISSIONS = [
  "dashboard.read",
  "product.read",
  "supplier.read",
  "customer.read",
  "inventory.read",
  "stock_count.read",
  "transfer.read",
  "purchase_order.read",
  "goods_receipt.read",
  "quotation.read",
  "sales_order.read",
  "invoice.read",
  "payment.read",
  "report.read",
];

describe("Demo Viewer role (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let email: string;
  let password: string;
  let token: string;
  let userId: string;
  let companyId: string;
  let branchId: string;
  let warehouseId: string;
  let productId: string;
  let supplierId: string;
  let customerId: string;
  let adminUserId: string;
  let employeeId: string;

  beforeAll(async () => {
    email = `demo.viewer.${Date.now()}@northstar.ph`;
    password = randomBytes(18).toString("base64url");
    const viewerRole = await prisma.role.findFirstOrThrow({ where: { name: "Demo Viewer" } });
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "paolo.lim@northstar.ph" } });
    companyId = admin.companyId;
    adminUserId = admin.id;
    const branches = await prisma.branch.findMany({ where: { companyId }, select: { id: true } });
    branchId = branches[0].id;
    warehouseId = (await prisma.warehouse.findFirstOrThrow({ where: { branchId } })).id;
    productId = (await prisma.product.findFirstOrThrow({ where: { companyId } })).id;
    supplierId = (await prisma.supplier.findFirstOrThrow({ where: { companyId } })).id;
    customerId = (await prisma.customer.findFirstOrThrow({ where: { companyId } })).id;
    employeeId = (await prisma.employee.findFirstOrThrow({ where: { companyId } })).id;

    const user = await prisma.user.create({
      data: {
        companyId,
        email,
        passwordHash: await hashPassword(password),
        roles: { create: [{ roleId: viewerRole.id }] },
        branchAccess: { create: branches.map((branch) => ({ branchId: branch.id })) },
      },
    });
    userId = user.id;
    token = await login(email, password);
  });

  afterAll(async () => {
    // Audit rows first (their actorId is set null when the user is deleted),
    // then the user, whose cascades remove roles, branch access, sessions and
    // reset tokens.
    await prisma.auditLog.deleteMany({ where: { actorId: userId } });
    await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    await prisma.$disconnect();
  });

  it("has exactly the read-only permission set and is company-wide", async () => {
    const me = await call("GET", "/auth/me", undefined, token);
    expect(me.status).toBe(200);
    expect([...(me.json.permissions as string[])].sort()).toEqual([...DEMO_PERMISSIONS].sort());
    expect(me.json.roles).toEqual(["Demo Viewer"]);
    expect(me.json.companyWide).toBe(true);
  });

  it("allows the business read endpoints", async () => {
    const allowed = [
      "/company",
      "/branches",
      "/warehouses?status=All",
      "/products",
      "/categories",
      "/units",
      "/suppliers",
      "/customers",
      "/inventory/balances",
      "/inventory/movements",
      "/stock-counts",
      "/transfers",
      "/purchase-orders",
      "/goods-receipts",
      "/quotations",
      "/sales-orders",
      "/invoices",
      "/payments",
      "/reports/sales",
      "/reports/inventory",
      "/reports/purchasing",
      "/reports/products",
    ];
    for (const path of allowed) {
      const result = await call("GET", path, undefined, token);
      expect({ path, status: result.status }).toEqual({ path, status: 200 });
    }
  });

  it("denies every mutating endpoint", async () => {
    const id = "does-not-exist";
    const mutations: [string, string, unknown?][] = [
      ["PATCH", `/users/${adminUserId}/roles`, { roleIds: [] }],
      ["POST", "/branches", { code: "DMO1", name: "Demo" }],
      ["PATCH", `/branches/${branchId}`, { name: "Demo" }],
      ["POST", "/warehouses", { code: "DMW1", name: "Demo", branchId }],
      ["PATCH", `/warehouses/${warehouseId}`, { name: "Demo" }],
      ["POST", "/products", { sku: "DM-1", name: "Demo", sellingPrice: 1 }],
      ["PATCH", `/products/${productId}`, { name: "Demo" }],
      ["POST", "/categories", { name: "Demo" }],
      ["POST", "/units", { code: "DMU", name: "Demo" }],
      ["POST", "/suppliers", { code: "DMS", name: "Demo" }],
      ["PATCH", `/suppliers/${supplierId}`, { name: "Demo" }],
      ["POST", "/customers", { code: "DMC", name: "Demo" }],
      ["PATCH", `/customers/${customerId}`, { name: "Demo" }],
      ["POST", "/employees", { employeeNo: "DM-1", firstName: "Demo", lastName: "User", branchId }],
      ["PATCH", `/employees/${employeeId}`, { firstName: "Demo" }],
      ["POST", "/inventory/adjustments", { productId, warehouseId, type: "increase", quantity: 1, reason: "Demo" }],
      ["POST", "/purchase-orders", { supplierId, warehouseId, lines: [{ productId, quantity: 1, unitCost: 1 }] }],
      ["POST", `/purchase-orders/${id}/submit`],
      ["POST", `/purchase-orders/${id}/approve`],
      ["POST", `/purchase-orders/${id}/reject`],
      ["POST", `/purchase-orders/${id}/receipts`, { lines: [] }],
      ["POST", "/sales-orders", { customerId, warehouseId, lines: [{ productId, quantity: 1, unitPrice: 1 }] }],
      ["POST", `/sales-orders/${id}/confirm`],
      ["POST", `/sales-orders/${id}/cancel`],
      ["POST", `/sales-orders/${id}/dispatch`, { idempotencyKey: "demo-1" }],
      ["POST", `/invoices/${id}/payments`, { amount: 1, method: "Cash", reference: "demo" }],
      ["POST", "/transfers", { fromWarehouseId: warehouseId, toWarehouseId: warehouseId, lines: [{ productId, quantity: 1 }] }],
      ["POST", `/transfers/${id}/approve`],
      ["POST", `/transfers/${id}/dispatch`, { idempotencyKey: "demo-1" }],
      ["POST", `/transfers/${id}/receive`, { lines: [] }],
      ["POST", "/stock-counts", { warehouseId }],
      ["PATCH", `/stock-counts/${id}`, { lines: [] }],
      ["POST", `/stock-counts/${id}/approve`],
      ["POST", `/stock-counts/${id}/post`, { idempotencyKey: "demo-1" }],
      ["POST", "/quotations", { customerId, branchId, lines: [{ productId, quantity: 1, unitPrice: 1 }] }],
      ["PATCH", `/quotations/${id}/status`, { status: "Sent" }],
      ["PATCH", "/settings", { company: { displayName: "Demo" } }],
    ];
    for (const [method, path, body] of mutations) {
      const result = await call(method, path, body, token);
      expect({ method, path, status: result.status }).toEqual({ method, path, status: 403 });
    }
  });

  it("denies the sensitive read endpoints (users, roles, audit log, settings)", async () => {
    for (const path of ["/users", "/roles", "/audit-logs", "/settings"]) {
      const result = await call("GET", path, undefined, token);
      expect({ path, status: result.status }).toEqual({ path, status: 403 });
    }
    // There is no session-listing endpoint; sessions are only checked server-side.
  });

  it("cannot change its own password through the reset flow", async () => {
    const resetToken = randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: createHash("sha256").update(resetToken).digest("hex"),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    const newPassword = randomBytes(18).toString("base64url");
    const reset = await call("POST", "/auth/reset-password", { token: resetToken, password: newPassword });
    expect(reset.status).toBe(403);
    expect(String(reset.json.message)).toContain("demo account");

    // The password really did not change.
    expect((await call("POST", "/auth/login", { email, password: newPassword })).status).toBe(401);
    expect((await call("POST", "/auth/login", { email, password })).status).toBe(201);
  });
});

export {};
