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

  /** Users assigned every currently-active branch right now (strict company-wide). */
  const companyWideUserIds = async (excludeAssignedTo?: string): Promise<string[]> => {
    const active = await prisma.branch.findMany({ where: { companyId, status: "Active" }, select: { id: true } });
    const users = await prisma.user.findMany({
      where: { companyId },
      select: { id: true, branchAccess: { select: { branchId: true } } },
    });
    return users
      .filter((user) => {
        const assigned = new Set(user.branchAccess.map((access) => access.branchId));
        return active.every((branch) => assigned.has(branch.id)) && !(excludeAssignedTo && assigned.has(excludeAssignedTo));
      })
      .map((user) => user.id);
  };

  const hasAccess = async (userId: string, branchId: string) =>
    Boolean(await prisma.userBranchAccess.findUnique({ where: { userId_branchId: { userId, branchId } } }));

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
    // Creation/reactivation grants access to every company-wide user, not just the admin.
    await prisma.userBranchAccess.deleteMany({ where: { branchId: { in: createdBranches } } });
    await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouses } } });
    await prisma.branch.deleteMany({ where: { id: { in: createdBranches } } });
    await prisma.$disconnect();
  });

  it("creates and edits a branch, normalizing the code", async () => {
    const eligibleBefore = await companyWideUserIds();
    expect(eligibleBefore).toContain(adminUserId);
    const created = await call("POST", "/branches", { code: "tst-b1", name: "Test Branch One", address: "1 Test St" }, admin);
    expect(created.status).toBe(201);
    expect(created.json.code).toBe("TST-B1");
    const id = created.json.id as string;
    createdBranches.push(id);
    // Company-wide users are granted the new branch in the creation transaction;
    // a branch-scoped user (ben) gets nothing.
    expect(await hasAccess(adminUserId, id)).toBe(true);
    expect(await hasAccess(benUserId, id)).toBe(false);

    const updated = await call("PATCH", `/branches/${id}`, { name: "Test Branch Renamed", address: "2 Test St" }, admin);
    expect(updated.status).toBe(200);
    expect(updated.json.name).toBe("Test Branch Renamed");
    expect(updated.json.address).toBe("2 Test St");

    const audit = await prisma.auditLog.findMany({ where: { action: "branch.created", entityId: id } });
    expect(audit).toHaveLength(1);
    expect(audit[0].branchId).toBe(id);
    expect(audit[0].metadata).toEqual({ code: "TST-B1", name: "Test Branch One", grantedUsers: eligibleBefore.length });
    const auditUpdate = await prisma.auditLog.findMany({ where: { action: "branch.updated", entityId: id } });
    expect(auditUpdate).toHaveLength(1);
    expect(auditUpdate[0].metadata).toEqual({
      code: "TST-B1",
      changes: { name: { from: "Test Branch One", to: "Test Branch Renamed" }, address: { from: "1 Test St", to: "2 Test St" } },
    } as unknown as Json);
  });

  it("keeps the creator company-wide after creating a branch, with no manual re-grant", async () => {
    const suffix = RUN.slice(-6);
    const first = await call("POST", "/branches", { code: `CW${suffix}A`, name: "Company Wide One" }, admin);
    expect(first.status).toBe(201);
    const firstId = first.json.id as string;
    createdBranches.push(firstId);

    // The creator still sees the new branch and can immediately act in it.
    const listed = (await call("GET", "/branches", undefined, admin)).json as unknown as { id: string }[];
    expect(listed.map((branch) => branch.id)).toContain(firstId);
    const warehouse = await call(
      "POST",
      "/warehouses",
      { code: `CW${suffix}W`, name: "Company Wide Warehouse", branchId: firstId },
      admin
    );
    expect(warehouse.status).toBe(201);
    createdWarehouses.push(warehouse.json.id as string);

    // ... and can immediately create a second branch (which requires company-wide access).
    const second = await call("POST", "/branches", { code: `CW${suffix}B`, name: "Company Wide Two" }, admin);
    expect(second.status).toBe(201);
    createdBranches.push(second.json.id as string);
    expect(await hasAccess(adminUserId, second.json.id as string)).toBe(true);
    expect(await hasAccess(benUserId, firstId)).toBe(false);
  });

  it("grants both branches to every company-wide user when two branches are created in parallel", async () => {
    const eligible = await companyWideUserIds();
    expect(eligible).toContain(adminUserId);
    const suffix = RUN.slice(-6);
    const [one, two] = await Promise.all([
      call("POST", "/branches", { code: `PA${suffix}`, name: "Parallel One" }, admin),
      call("POST", "/branches", { code: `PB${suffix}`, name: "Parallel Two" }, admin),
    ]);
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    const ids = [one.json.id as string, two.json.id as string];
    createdBranches.push(...ids);

    for (const id of ids) {
      const assigned = await prisma.userBranchAccess.findMany({ where: { branchId: id }, select: { userId: true } });
      expect(assigned.map((access) => access.userId).sort()).toEqual([...eligible].sort());
    }
    expect(await hasAccess(benUserId, ids[0])).toBe(false);
    expect(await hasAccess(benUserId, ids[1])).toBe(false);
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
    // Editing a branch also requires company-wide access, even with branch.manage.
    expect((await call("PATCH", `/branches/${qc.id}`, { name: "Ben Rename" }, ben)).status).toBe(403);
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
    expect((await call("PATCH", `/branches/${id}`, { status: "Inactive" }, admin)).json.status).toBe("Inactive");
    // Deactivation drops the active count while assignments stay, so the admin
    // remains company-wide: the reactivation below (which requires it) succeeds.
    // An inactive branch cannot take a new active warehouse.
    const warehouse = await call(
      "POST",
      "/warehouses",
      { code: `X${RUN.slice(-6)}`, name: "Too Early", branchId: id },
      admin
    );
    expect(warehouse.status).toBe(400);
    expect(String(warehouse.json.message)).toContain("inactive");
    expect((await call("PATCH", `/branches/${id}`, { status: "Active" }, admin)).json.status).toBe("Active");
    // Assignments persisted through deactivation, so reactivation grants no new
    // rows and never duplicates the admin's.
    const reactivated = await prisma.auditLog.findFirstOrThrow({ where: { action: "branch.reactivated", entityId: id } });
    expect(reactivated.metadata).toEqual({
      code: `B${RUN.slice(-5)}`,
      changes: { status: { from: "Inactive", to: "Active" } },
      grantedUsers: 0,
    } as unknown as Json);
    expect(await prisma.userBranchAccess.count({ where: { userId: adminUserId, branchId: id } })).toBe(1);
  });

  it("restores company-wide scope for company-wide users when an inactive branch is reactivated", async () => {
    const code = `R${RUN.slice(-6)}`;
    const created = await call("POST", "/branches", { code, name: "Dormant Branch", status: "Inactive" }, admin);
    expect(created.status).toBe(201);
    expect(created.json.status).toBe("Inactive");
    const id = created.json.id as string;
    createdBranches.push(id);
    // Created inactive: nobody is granted yet.
    const createdAudit = await prisma.auditLog.findFirstOrThrow({ where: { action: "branch.created", entityId: id } });
    expect(createdAudit.metadata).toEqual({ code, name: "Dormant Branch", grantedUsers: 0 });
    expect(await hasAccess(adminUserId, id)).toBe(false);

    const eligible = await companyWideUserIds();
    expect(eligible).toContain(adminUserId);
    const reactivated = await call("PATCH", `/branches/${id}`, { status: "Active" }, admin);
    expect(reactivated.status).toBe(200);
    expect(reactivated.json.status).toBe("Active");

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "branch.reactivated", entityId: id } });
    expect(audit.metadata).toEqual({
      code,
      changes: { status: { from: "Inactive", to: "Active" } },
      grantedUsers: eligible.length,
    } as unknown as Json);
    for (const userId of eligible) expect(await hasAccess(userId, id)).toBe(true);
    expect(await hasAccess(benUserId, id)).toBe(false);

    // The restored scope is usable immediately.
    const warehouse = await call(
      "POST",
      "/warehouses",
      { code: `RW${RUN.slice(-6)}`, name: "Reactivated Warehouse", branchId: id },
      admin
    );
    expect(warehouse.status).toBe(201);
    createdWarehouses.push(warehouse.json.id as string);
  });

  it("rejects new documents for an inactive warehouse", async () => {
    const created = await call("POST", "/warehouses", { code: `I${RUN.slice(-5)}`, name: "Inactive", branchId: mnl.id }, admin);
    const warehouseId = created.json.id as string;
    createdWarehouses.push(warehouseId);
    expect((await call("PATCH", `/warehouses/${warehouseId}`, { status: "Inactive" }, admin)).json.status).toBe("Inactive");

    // Listing defaults to Active only; management screens can ask for every
    // status (or just the inactive ones) to reactivate warehouses.
    const listedIds = async (path: string) =>
      ((await call("GET", path, undefined, admin)).json as unknown as { id: string }[]).map((entry) => entry.id);
    expect(await listedIds("/warehouses")).not.toContain(warehouseId);
    expect(await listedIds("/warehouses?status=Inactive")).toContain(warehouseId);
    expect(await listedIds("/warehouses?status=All")).toContain(warehouseId);
    expect(await listedIds("/warehouses?branch=MNL&status=All")).toContain(warehouseId);
    expect((await call("GET", "/warehouses?status=Nope", undefined, admin)).status).toBe(400);
    const inactiveRow = ((await call("GET", "/warehouses?status=Inactive", undefined, admin)).json as unknown as { id: string; status: string }[]).find(
      (entry) => entry.id === warehouseId
    );
    expect(inactiveRow?.status).toBe("Inactive");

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
    const failed = await call("PATCH", `/branches/${id}`, { name: `${AUDIT_FAIL_SENTINEL}Name` }, admin);
    expect(failed.status).toBe(500);
    const branch = await prisma.branch.findUniqueOrThrow({ where: { id } });
    expect(branch.name).toBe("Atomic Branch");
    expect(await prisma.auditLog.count({ where: { entityId: id, action: "branch.updated" } })).toBe(0);
  });

  it("rolls back branch creation and its grants when the audit write fails", async () => {
    const code = `Z${RUN.slice(-6)}`;
    // The sentinel rides in the branch name, which the branch.created audit
    // metadata carries; the grant runs before the audit insert in the same
    // transaction, so the failure must undo both.
    const failed = await call("POST", "/branches", { code, name: `${AUDIT_FAIL_SENTINEL}Atomic Branch` }, admin);
    expect(failed.status).toBe(500);
    expect(await prisma.branch.findFirst({ where: { companyId, code } })).toBeNull();
    expect(await prisma.userBranchAccess.count({ where: { branch: { code } } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "branch.created", metadata: { path: ["code"], equals: code } } })).toBe(0);

    // Same guarantee on reactivation: the branch stays inactive and ungranted.
    const reactivateCode = `Y${RUN.slice(-6)}`;
    const dormant = await call("POST", "/branches", { code: reactivateCode, name: "Atomic Dormant", status: "Inactive" }, admin);
    expect(dormant.status).toBe(201);
    const dormantId = dormant.json.id as string;
    createdBranches.push(dormantId);
    const failedReactivation = await call(
      "PATCH",
      `/branches/${dormantId}`,
      { status: "Active", name: `${AUDIT_FAIL_SENTINEL}Renamed` },
      admin
    );
    expect(failedReactivation.status).toBe(500);
    expect((await prisma.branch.findUniqueOrThrow({ where: { id: dormantId } })).status).toBe("Inactive");
    expect(await hasAccess(adminUserId, dormantId)).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "branch.reactivated", entityId: dormantId } })).toBe(0);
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
