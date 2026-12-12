/**
 * Audit atomicity: the audit row commits or rolls back with the change.
 * The API runs with AUDIT_FAIL_SENTINEL set, and each fixture embeds it so the
 * audit insert throws once; the business change must not persist. The normal
 * path afterwards must write exactly one audit row with the usual fields.
 * Black-box HTTP against the built API + embedded PostgreSQL from global setup.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { AUDIT_FAIL_SENTINEL, TEST_DATABASE_URL } from "./env";

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";
const S = AUDIT_FAIL_SENTINEL;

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

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

describe("Audit atomicity (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let token: string;
  let companyId: string;
  let warehouse: { id: string; code: string; branchId: string };
  let product: { id: string; sku: string };
  let customerId: string;
  let supplierId: string;
  let targetUserId: string;
  let auditorRoleId: string;
  let originalDisplayName: string;
  let originalRoles: string[];

  beforeAll(async () => {
    token = await login();
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "paolo.lim@northstar.ph" } });
    companyId = admin.companyId;
    warehouse = await prisma.warehouse.findFirstOrThrow({ where: { branch: { code: "MNL" } } });
    product = await prisma.product.findFirstOrThrow({ where: { sku: "LOG-M185" } });
    customerId = (await prisma.customer.findFirstOrThrow()).id;
    supplierId = (await prisma.supplier.findFirstOrThrow()).id;
    targetUserId = (await prisma.user.findUniqueOrThrow({ where: { email: "grace.uy@northstar.ph" } })).id;
    auditorRoleId = (await prisma.role.findFirstOrThrow({ where: { name: "Auditor" } })).id;
    originalDisplayName = (await prisma.company.findUniqueOrThrow({ where: { id: companyId } })).displayName;
    originalRoles = (await prisma.userRole.findMany({ where: { userId: targetUserId } })).map((entry) => entry.roleId);
  });

  afterAll(async () => {
    await prisma.company.update({ where: { id: companyId }, data: { displayName: originalDisplayName } });
    await prisma.companySetting.deleteMany({ where: { companyId } });
    await prisma.userRole.deleteMany({ where: { userId: targetUserId } });
    await prisma.userRole.createMany({ data: originalRoles.map((roleId) => ({ userId: targetUserId, roleId })) });
    await prisma.$disconnect();
  });

  it("rolls back a payment when its audit insert fails", async () => {
    const so = await prisma.salesOrder.create({
      data: {
        companyId,
        customerId,
        branchId: warehouse.branchId,
        warehouseId: warehouse.id,
        number: `AT-SO-${unique()}`,
        status: "Confirmed",
        items: { create: { productId: product.id, quantity: 2, unitPrice: 100 } },
      },
    });
    const sentinelNumber = `${S}INV-${unique()}`;
    const invoice = await prisma.invoice.create({
      data: {
        companyId,
        customerId,
        salesOrderId: so.id,
        branchId: warehouse.branchId,
        number: sentinelNumber,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86_400_000),
      },
    });
    const pay = (key: string) =>
      call("POST", `/invoices/${invoice.id}/payments`, { amount: 10, method: "Cash", reference: "atomicity", idempotencyKey: key }, token);

    expect((await pay(`fail-${unique()}`)).status).toBe(500);
    expect(await prisma.payment.count({ where: { invoiceId: invoice.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "payment.recorded", metadata: { path: ["invoice"], equals: sentinelNumber } } })).toBe(0);

    const normalNumber = `AT-INV-${unique()}`;
    await prisma.invoice.update({ where: { id: invoice.id }, data: { number: normalNumber } });
    expect((await pay(`ok-${unique()}`)).status).toBe(201);

    const rows = await prisma.auditLog.findMany({ where: { action: "payment.recorded", metadata: { path: ["invoice"], equals: normalNumber } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe("Payment");
    expect(rows[0].branchId).toBe(warehouse.branchId);
    expect(rows[0].metadata).toEqual({ number: expect.any(String), invoice: normalNumber, amount: 10 });
  });

  it("rolls back a goods receipt when its audit insert fails", async () => {
    const sentinelNumber = `${S}PO-${unique()}`;
    const po = await prisma.purchaseOrder.create({
      data: {
        companyId,
        supplierId,
        branchId: warehouse.branchId,
        warehouseId: warehouse.id,
        number: sentinelNumber,
        status: "Approved",
        items: { create: { productId: product.id, quantityOrdered: 5, unitCost: 10 } },
      },
      include: { items: true },
    });
    const poItemId = po.items[0].id;
    const receive = () =>
      call("POST", `/purchase-orders/${po.id}/receipts`, { lines: [{ poItemId, received: 5, accepted: 5, rejected: 0, damaged: 0 }] }, token);

    expect((await receive()).status).toBe(500);
    expect(await prisma.goodsReceipt.count({ where: { purchaseOrderId: po.id } })).toBe(0);
    expect((await prisma.purchaseOrderItem.findUniqueOrThrow({ where: { id: poItemId } })).quantityReceived).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "goods_receipt.posted", metadata: { path: ["purchaseOrder"], equals: sentinelNumber } } })).toBe(0);

    const normalNumber = `AT-PO-${unique()}`;
    await prisma.purchaseOrder.update({ where: { id: po.id }, data: { number: normalNumber } });
    expect((await receive()).status).toBe(201);

    const rows = await prisma.auditLog.findMany({ where: { action: "goods_receipt.posted", metadata: { path: ["purchaseOrder"], equals: normalNumber } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe("GoodsReceipt");
    expect(rows[0].branchId).toBe(warehouse.branchId);
    expect(rows[0].metadata).toEqual({ number: expect.any(String), purchaseOrder: normalNumber, accepted: 5 });
  });

  it("rolls back an inventory adjustment when its audit insert fails", async () => {
    const balance = await prisma.inventoryBalance.findFirstOrThrow({ where: { productId: product.id, warehouseId: warehouse.id } });
    const adjust = (reason: string) =>
      call("POST", "/inventory/adjustments", { productId: product.id, warehouseId: warehouse.id, type: "increase", quantity: 1, reason }, token);

    expect((await adjust(`${S}ADJ`)).status).toBe(500);
    expect((await prisma.inventoryBalance.findUniqueOrThrow({ where: { id: balance.id } })).onHand).toBe(balance.onHand);
    expect(await prisma.stockMovement.count({ where: { reason: `${S}ADJ` } })).toBe(0);

    const normalReason = `atomicity ${unique()}`;
    expect((await adjust(normalReason)).status).toBe(201);

    const rows = await prisma.auditLog.findMany({ where: { action: "inventory.adjusted", metadata: { path: ["reason"], equals: normalReason } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe("StockMovement");
    expect(rows[0].branchId).toBe(warehouse.branchId);
    expect(rows[0].metadata).toEqual({ product: product.sku, warehouse: warehouse.code, quantity: 1, reason: normalReason });
    expect((await prisma.inventoryBalance.findUniqueOrThrow({ where: { id: balance.id } })).onHand).toBe(balance.onHand + 1);
  });

  it("rolls back a stock-count post when its audit insert fails", async () => {
    const sentinelNumber = `${S}CNT-${unique()}`;
    const count = await prisma.stockCount.create({
      data: {
        companyId,
        warehouseId: warehouse.id,
        number: sentinelNumber,
        status: "Approved",
        items: { create: { productId: product.id, systemQuantity: 10, countedQuantity: 9 } },
      },
    });
    const post = (key: string) => call("POST", `/stock-counts/${count.id}/post`, { idempotencyKey: key }, token);

    expect((await post(`fail-${unique()}`)).status).toBe(500);
    expect((await prisma.stockCount.findUniqueOrThrow({ where: { id: count.id } })).status).toBe("Approved");
    expect(await prisma.auditLog.count({ where: { action: "stock_count.posted", metadata: { path: ["number"], equals: sentinelNumber } } })).toBe(0);

    const normalNumber = `AT-CNT-${unique()}`;
    await prisma.stockCount.update({ where: { id: count.id }, data: { number: normalNumber } });
    expect((await post(`ok-${unique()}`)).status).toBe(201);

    const rows = await prisma.auditLog.findMany({ where: { action: "stock_count.posted", metadata: { path: ["number"], equals: normalNumber } } });
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe("StockCount");
    expect(rows[0].entityId).toBe(count.id);
    expect(rows[0].branchId).toBe(warehouse.branchId);
    expect(rows[0].metadata).toEqual({ number: normalNumber });
  });

  it("rolls back a settings update when its audit insert fails", async () => {
    const before = (await call("GET", "/settings", undefined, token)).json as { company: { displayName: string }; stock: { overReceiptTolerancePct: number } };
    const sentinelName = `${S}NAME`;
    const failedTolerance = before.stock.overReceiptTolerancePct === 42 ? 43 : 42;

    const failed = await call("PATCH", "/settings", { company: { displayName: sentinelName }, stock: { overReceiptTolerancePct: failedTolerance } }, token);
    expect(failed.status).toBe(500);
    const unchanged = (await call("GET", "/settings", undefined, token)).json as typeof before;
    expect(unchanged.company.displayName).toBe(before.company.displayName);
    expect(unchanged.stock.overReceiptTolerancePct).toBe(before.stock.overReceiptTolerancePct);

    const normalName = `${before.company.displayName} (audit test)`;
    expect((await call("PATCH", "/settings", { company: { displayName: normalName } }, token)).status).toBe(200);

    const rows = await prisma.auditLog.findMany({ where: { action: "settings.updated" } });
    const row = rows.find((entry) => JSON.stringify(entry.metadata).includes(normalName));
    expect(row).toBeDefined();
    expect(row!.entityType).toBe("Settings");
    expect(row!.entityId).toBe(companyId);
    expect(row!.metadata).toEqual({ changes: { "company.displayName": { from: before.company.displayName, to: normalName } } });
  });

  it("rolls back a role change when its audit insert fails", async () => {
    const sentinelRole = await prisma.role.create({
      data: { id: `${S}ROLE`, companyId, name: `${S}Role` },
    });
    const setRoles = (roleIds: string[]) => call("PATCH", `/users/${targetUserId}/roles`, { roleIds }, token);

    expect((await setRoles([sentinelRole.id])).status).toBe(500);
    const unchanged = await prisma.userRole.findMany({ where: { userId: targetUserId } });
    expect(unchanged.map((entry) => entry.roleId).sort()).toEqual([...originalRoles].sort());
    expect(await prisma.auditLog.count({ where: { action: "user.roles_changed" } })).toBe(0);

    expect((await setRoles([auditorRoleId])).status).toBe(200);
    const rows = await prisma.auditLog.findMany({ where: { action: "user.roles_changed" } });
    expect(rows).toHaveLength(1);
    expect(rows[0].entityType).toBe("User");
    expect(rows[0].entityId).toBe(targetUserId);
    expect(rows[0].metadata).toEqual({ roleIds: [auditorRoleId] });
    expect((await prisma.userRole.findMany({ where: { userId: targetUserId } })).map((entry) => entry.roleId)).toEqual([auditorRoleId]);
  });
});

export {};
