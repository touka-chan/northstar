/**
 * Branch and warehouse management: create/edit, immutable identifiers,
 * permissions and scope, deactivation guards, inactive-warehouse rejection in
 * document flows, audit atomicity, and the idempotent permission migration.
 */
import { execSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Client } from "pg";
import { AUDIT_FAIL_SENTINEL, TEST_DATABASE_URL } from "./env";

jest.setTimeout(600_000);

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";
const ROOT = path.join(__dirname, "..");
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const PERM_DB = `perm_${RUN}`;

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

const urlFor = (database: string) => {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  return url.toString();
};

describe("Branch and warehouse management (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let admin: string;
  let ana: string;
  let ben: string;
  let companyId: string;
  let mnl: { id: string; code: string; warehouses: { id: string; code: string }[] };
  let qc: { id: string; code: string; warehouses: { id: string; code: string }[] };
  let supplierId: string;
  let customerId: string;
  let productId: string;
  let scopedRoleId = "";
  let benUserId = "";
  let adminUserId = "";
  const createdBranches: string[] = [];
  const createdWarehouses: string[] = [];
  const createdPurchaseOrders: string[] = [];

  /** A new branch is not in the admin's access list: grant it so the company-wide heuristic holds. */
  const grantAdmin = async (branchId: string) => {
    await prisma.userBranchAccess.create({ data: { userId: adminUserId, branchId } });
  };

  beforeAll(async () => {
    admin = await login("paolo.lim@northstar.ph");
    ana = await login("ana.alvarez@northstar.ph");
    ben = await login("ben.tan@northstar.ph");

    const branches = (await call("GET", "/branches", undefined, admin)).json as unknown as {
      id: string;
      code: string;
      warehouses: { id: string; code: string }[];
    }[];
    mnl = branches.find((branch) => branch.code === "MNL")!;
    qc = branches.find((branch) => branch.code === "QC")!;
    supplierId = ((await call("GET", "/suppliers", undefined, admin)).json as unknown as { id: string }[])[0].id;
    customerId = ((await call("GET", "/customers", undefined, admin)).json as unknown as { id: string }[])[0].id;
    productId = ((await call("GET", "/products?search=LOG-M185", undefined, admin)).json.items as unknown as { id: string; sku: string }[]).find(
      (entry) => entry.sku === "LOG-M185"
    )!.id;

    const user = await prisma.user.findUniqueOrThrow({ where: { email: "paolo.lim@northstar.ph" } });
    companyId = user.companyId;
    adminUserId = user.id;
    benUserId = (await prisma.user.findUniqueOrThrow({ where: { email: "ben.tan@northstar.ph" } })).id;

    // A branch-scoped role that holds both new permissions.
    const permissions = await prisma.permission.findMany({ where: { code: { in: ["branch.manage", "warehouse.manage"] } } });
    const role = await prisma.role.create({
      data: {
        companyId,
        name: `Scoped Admin ${RUN}`,
        permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) },
      },
    });
    scopedRoleId = role.id;
    await prisma.userRole.create({ data: { userId: benUserId, roleId: role.id } });
  });

  afterAll(async () => {
    if (scopedRoleId) {
      await prisma.userRole.deleteMany({ where: { roleId: scopedRoleId } });
      await prisma.role.delete({ where: { id: scopedRoleId } }).catch(() => undefined);
    }
    // Leave the shared test database as it was for the other suites.
    const entities = [...createdBranches, ...createdWarehouses];
    await prisma.auditLog.deleteMany({ where: { OR: [{ branchId: { in: entities } }, { entityId: { in: entities } }] } });
    await prisma.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: { in: createdPurchaseOrders } } });
    await prisma.purchaseOrder.deleteMany({ where: { id: { in: createdPurchaseOrders } } });
    await prisma.inventoryBalance.deleteMany({ where: { warehouseId: { in: createdWarehouses } } });
    await prisma.userBranchAccess.deleteMany({ where: { userId: adminUserId, branchId: { in: createdBranches } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouses } } });
    await prisma.branch.deleteMany({ where: { id: { in: createdBranches } } });
    await prisma.$disconnect();
  });

  it("creates and edits a branch, normalizing the code", async () => {
    const created = await call("POST", "/branches", { code: "tst-b1", name: "Test Branch One", address: "1 Test St" }, admin);
    expect(created.status).toBe(201);
    expect(created.json.code).toBe("TST-B1");
    const id = created.json.id as string;
    createdBranches.push(id);
    await grantAdmin(id);

    const updated = await call("PATCH", `/branches/${id}`, { name: "Test Branch Renamed", address: "2 Test St" }, admin);
    expect(updated.status).toBe(200);
    expect(updated.json.name).toBe("Test Branch Renamed");
    expect(updated.json.address).toBe("2 Test St");

    const audit = await prisma.auditLog.findMany({ where: { action: "branch.created", entityId: id } });
    expect(audit).toHaveLength(1);
    expect(audit[0].branchId).toBe(id);
    expect(audit[0].metadata).toEqual({ code: "TST-B1" });
    const auditUpdate = await prisma.auditLog.findMany({ where: { action: "branch.updated", entityId: id } });
    expect(auditUpdate).toHaveLength(1);
    expect(auditUpdate[0].metadata).toEqual({
      code: "TST-B1",
      changes: { name: { from: "Test Branch One", to: "Test Branch Renamed" }, address: { from: "1 Test St", to: "2 Test St" } },
    } as unknown as Json);
  });

  it("rejects duplicate and invalid branch codes and code changes", async () => {
    expect((await call("POST", "/branches", { code: "MNL", name: "Duplicate" }, admin)).status).toBe(409);
    expect((await call("POST", "/branches", { code: "bad code!", name: "Invalid" }, admin)).status).toBe(400);
    const id = ((await call("GET", "/branches", undefined, admin)).json as unknown as { id: string; code: string }[]).find(
      (branch) => branch.code === "MNL"
    )!.id;
    const changed = await call("PATCH", `/branches/${id}`, { code: "MNL2" }, admin);
    expect(changed.status).toBe(400);
    expect(String(changed.json.message)).toContain("cannot be changed");
  });

  it("creates and edits a warehouse, rejecting code and branch changes", async () => {
    const code = `W${RUN.slice(-6)}`;
    const created = await call("POST", "/warehouses", { code, name: "Test Warehouse", branchId: mnl.id }, admin);
    expect(created.status).toBe(201);
    expect(created.json.code).toBe(code.toUpperCase());
    const id = created.json.id as string;
    createdWarehouses.push(id);

    expect((await call("PATCH", `/warehouses/${id}`, { name: "Renamed Warehouse" }, admin)).json.name).toBe("Renamed Warehouse");
    expect((await call("PATCH", `/warehouses/${id}`, { code: "NEWCODE" }, admin)).status).toBe(400);
    expect((await call("PATCH", `/warehouses/${id}`, { branchId: qc.id }, admin)).status).toBe(400);
    expect((await call("POST", "/warehouses", { code, name: "Duplicate", branchId: mnl.id }, admin)).status).toBe(409);
    expect((await call("POST", "/warehouses", { code: "BAD CODE", name: "Invalid", branchId: mnl.id }, admin)).status).toBe(400);
    expect((await call("POST", "/warehouses", { code: "OKCODE", name: "No branch", branchId: "nope" }, admin)).status).toBe(400);

    const audit = await prisma.auditLog.findMany({ where: { action: "warehouse.created", entityId: id } });
    expect(audit).toHaveLength(1);
    expect(audit[0].branchId).toBe(mnl.id);
    expect(audit[0].metadata).toEqual({ code: code.toUpperCase() });
  });

  it("enforces the permission and the branch scope", async () => {
    expect((await call("POST", "/branches", { code: "NOPE1", name: "Nope" }, ana)).status).toBe(403);
    expect((await call("POST", "/warehouses", { code: "NOPE2", name: "Nope", branchId: mnl.id }, ana)).status).toBe(403);

    // ben is branch-scoped (MNL) and now holds both permissions through a test role.
    expect((await call("POST", "/branches", { code: "NOPE3", name: "Nope" }, ben)).status).toBe(403);
    expect((await call("POST", "/warehouses", { code: "NOPE4", name: "Nope", branchId: qc.id }, ben)).status).toBe(403);
    const scopedWarehouse = await call("POST", "/warehouses", { code: `S${RUN.slice(-5)}`, name: "Scoped ok", branchId: mnl.id }, ben);
    expect(scopedWarehouse.status).toBe(201);
    createdWarehouses.push(scopedWarehouse.json.id as string);
  });

  it("refuses to deactivate a warehouse with stock or open documents, and deactivates a clean one", async () => {
    // Stock only (no documents) so the stock guard is what refuses it.
    const stocked = await call("POST", "/warehouses", { code: `K${RUN.slice(-5)}`, name: "Stocked", branchId: mnl.id }, admin);
    const stockedId = stocked.json.id as string;
    createdWarehouses.push(stockedId);
    await prisma.inventoryBalance.create({ data: { companyId, productId, warehouseId: stockedId, onHand: 1 } });
    const refused = await call("PATCH", `/warehouses/${stockedId}`, { status: "Inactive" }, admin);
    expect(refused.status).toBe(400);
    expect(String(refused.json.message)).toContain("stock");

    const created = await call("POST", "/warehouses", { code: `O${RUN.slice(-5)}`, name: "Open Docs", branchId: mnl.id }, admin);
    const warehouseId = created.json.id as string;
    createdWarehouses.push(warehouseId);
    const po = await call(
      "POST",
      "/purchase-orders",
      { supplierId, warehouseId, lines: [{ productId, quantity: 1, unitCost: 10 }] },
      admin
    );
    expect(po.status).toBe(201);
    createdPurchaseOrders.push(po.json.id as string);
    const withDocs = await call("PATCH", `/warehouses/${warehouseId}`, { status: "Inactive" }, admin);
    expect(withDocs.status).toBe(400);
    expect(String(withDocs.json.message)).toContain("open documents");

    const clean = await call("POST", "/warehouses", { code: `C${RUN.slice(-5)}`, name: "Clean", branchId: mnl.id }, admin);
    const cleanId = clean.json.id as string;
    createdWarehouses.push(cleanId);
    const deactivated = await call("PATCH", `/warehouses/${cleanId}`, { status: "Inactive" }, admin);
    expect(deactivated.status).toBe(200);
    expect(deactivated.json.status).toBe("Inactive");
    const reactivated = await call("PATCH", `/warehouses/${cleanId}`, { status: "Active" }, admin);
    expect(reactivated.status).toBe(200);
    expect(reactivated.json.status).toBe("Active");
    const audit = await prisma.auditLog.findMany({ where: { entityId: cleanId, action: { in: ["warehouse.deactivated", "warehouse.reactivated"] } } });
    expect(audit.map((entry) => entry.action).sort()).toEqual(["warehouse.deactivated", "warehouse.reactivated"]);
    expect(audit[0].metadata).toHaveProperty("changes.status");
  });

  it("refuses to deactivate a branch with an active warehouse", async () => {
    const refused = await call("PATCH", `/branches/${mnl.id}`, { status: "Inactive" }, admin);
    expect(refused.status).toBe(400);
    expect(String(refused.json.message)).toContain("active warehouse");

    const created = await call("POST", "/branches", { code: `B${RUN.slice(-5)}`, name: "Empty Branch" }, admin);
    const id = created.json.id as string;
    createdBranches.push(id);
    await grantAdmin(id);
    expect((await call("PATCH", `/branches/${id}`, { status: "Inactive" }, admin)).json.status).toBe("Inactive");
    expect((await call("PATCH", `/branches/${id}`, { status: "Active" }, admin)).json.status).toBe("Active");
  });

  it("rejects new documents for an inactive warehouse", async () => {
    const created = await call("POST", "/warehouses", { code: `I${RUN.slice(-5)}`, name: "Inactive", branchId: mnl.id }, admin);
    const warehouseId = created.json.id as string;
    createdWarehouses.push(warehouseId);
    expect((await call("PATCH", `/warehouses/${warehouseId}`, { status: "Inactive" }, admin)).json.status).toBe("Inactive");

    expect((await call("POST", "/purchase-orders", { supplierId, warehouseId, lines: [{ productId, quantity: 1, unitCost: 10 }] }, admin)).status).toBe(400);
    expect((await call("POST", "/sales-orders", { customerId, warehouseId, lines: [{ productId, quantity: 1, unitPrice: 100 }] }, admin)).status).toBe(400);
    expect(
      (await call("POST", "/transfers", { fromWarehouseId: warehouseId, toWarehouseId: qc.warehouses[0].id, lines: [{ productId, quantity: 1 }] }, admin)).status
    ).toBe(400);
    expect((await call("POST", "/stock-counts", { warehouseId }, admin)).status).toBe(400);
  });

  it("rolls the change back when the audit write fails", async () => {
    const created = await call("POST", "/branches", { code: `A${RUN.slice(-5)}`, name: "Atomic Branch" }, admin);
    const id = created.json.id as string;
    createdBranches.push(id);
    await grantAdmin(id);
    const failed = await call("PATCH", `/branches/${id}`, { name: `${AUDIT_FAIL_SENTINEL}Name` }, admin);
    expect(failed.status).toBe(500);
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id } });
    expect(branch.name).toBe("Atomic Branch");
    expect(await prisma.auditLog.count({ where: { entityId: id, action: "branch.updated" } })).toBe(0);
  });

  it("migrates the permissions idempotently and grants exactly the admin roles", async () => {
    const server = new Client({ connectionString: urlFor("postgres") });
    await server.connect();
    try {
      await server.query(`CREATE DATABASE "${PERM_DB}"`);
    } finally {
      await server.end();
    }
    const env = { ...process.env, DATABASE_URL: urlFor(PERM_DB) };
    execSync("npx prisma migrate deploy", { cwd: ROOT, env, stdio: "pipe" });
    execSync("npx ts-node prisma/seed.ts", { cwd: ROOT, env, stdio: "pipe" });

    const client = new Client({ connectionString: urlFor(PERM_DB) });
    await client.connect();
    try {
      const snapshot = await client.query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM "RolePermission"`);
      const baseline = await client.query<{ role: string; code: string }>(
        `SELECT r."name" AS role, p."code" AS code FROM "RolePermission" rp
         JOIN "Role" r ON r."id" = rp."roleId" JOIN "Permission" p ON p."id" = rp."permissionId"
         WHERE p."code" IN ('branch.manage','warehouse.manage') ORDER BY r."name", p."code"`
      );

      // Remove them to prove the migration inserts what is missing.
      await client.query(`DELETE FROM "Permission" WHERE "code" IN ('branch.manage','warehouse.manage')`);

      const sql = await fs.readFile(
        path.join(ROOT, "prisma", "migrations", "20261214100000_branch_warehouse_permissions", "migration.sql"),
        "utf8"
      );
      await client.query(sql);
      const afterFirst = await client.query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM "RolePermission"`);
      await client.query(sql);
      const afterSecond = await client.query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM "RolePermission"`);

      const grants = await client.query<{ role: string; code: string }>(
        `SELECT r."name" AS role, p."code" AS code FROM "RolePermission" rp
         JOIN "Role" r ON r."id" = rp."roleId" JOIN "Permission" p ON p."id" = rp."permissionId"
         WHERE p."code" IN ('branch.manage','warehouse.manage') ORDER BY r."name", p."code"`
      );
      expect(afterFirst.rows[0].total).toBe(snapshot.rows[0].total);
      expect(afterSecond.rows[0].total).toBe(afterFirst.rows[0].total);
      expect(grants.rows).toEqual(baseline.rows);
      expect(new Set(grants.rows.map((row) => row.role))).toEqual(new Set(["Super Admin", "Company Owner", "Company Admin"]));
      expect(grants.rows).toHaveLength(6);
    } finally {
      await client.end();
      const cleanup = new Client({ connectionString: urlFor("postgres") });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE IF EXISTS "${PERM_DB}" WITH (FORCE)`);
      await cleanup.end();
    }
  });
});

export {};
