/**
 * The demo-account provisioning core (scripts/create-demo-user.ts): creates the
 * Demo Viewer account, it can log in through the API, it is read-only and
 * company-wide, and a second run updates (new password, unlock, single role, no
 * duplicate branch rows) instead of duplicating. Embedded PostgreSQL from the
 * global setup.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";
import { DEMO_ROLE, provisionDemoUser } from "../scripts/create-demo-user";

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

describe("Demo account provisioning script (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  const email = `demo.script.${Date.now()}@northstar.ph`;
  const password = randomBytes(18).toString("base64url");
  let companyId = "";
  let activeBranches = 0;
  let userId = "";

  beforeAll(async () => {
    const role = await prisma.role.findFirstOrThrow({ where: { name: DEMO_ROLE } });
    companyId = role.companyId;
    activeBranches = await prisma.branch.count({ where: { companyId, status: "Active" } });
  });

  afterAll(async () => {
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { entityId: userId } });
      await prisma.employee.deleteMany({ where: { userId } });
      await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
    await prisma.$disconnect();
  });

  it("creates the demo account and it logs in read-only and company-wide", async () => {
    const result = await provisionDemoUser(prisma, { email, password });
    expect(result).toEqual({ email, role: DEMO_ROLE, branchesGranted: activeBranches, created: true });

    const user = await prisma.user.findUniqueOrThrow({ where: { email }, include: { roles: true, branchAccess: true, employee: true } });
    userId = user.id;
    expect(user.status).toBe("Active");
    expect(user.roles).toHaveLength(1);
    expect(user.branchAccess).toHaveLength(activeBranches);
    expect(user.employee?.firstName).toBe("Demo");
    expect(user.employee?.lastName).toBe("Viewer");

    const login = await call("POST", "/auth/login", { email, password });
    expect(login.status).toBe(201);
    const token = login.json.accessToken as string;
    const me = await call("GET", "/auth/me", undefined, token);
    expect(me.json.roles).toEqual([DEMO_ROLE]);
    expect(me.json.name).toBe("Demo Viewer");
    expect(me.json.companyWide).toBe(true);
    expect((me.json.branches as unknown[]).length).toBe(activeBranches);

    // Read-only: a write endpoint is denied.
    expect((await call("POST", "/branches", { code: "DMO9", name: "Nope" }, token)).status).toBe(403);
    // ... while a read endpoint is allowed.
    expect((await call("GET", "/purchase-orders", undefined, token)).status).toBe(200);
  });

  it("re-running updates instead of duplicating: password, unlock and a single role", async () => {
    const auditor = await prisma.role.findFirstOrThrow({ where: { name: "Auditor", companyId } });
    await prisma.userRole.create({ data: { userId, roleId: auditor.id } });
    await prisma.user.update({
      where: { id: userId },
      data: { status: "Inactive", failedLoginCount: 4, lockedUntil: new Date(Date.now() + 600_000) },
    });

    const newPassword = randomBytes(18).toString("base64url");
    const result = await provisionDemoUser(prisma, { email: email.toUpperCase(), password: newPassword });
    expect(result).toEqual({ email, role: DEMO_ROLE, branchesGranted: activeBranches, created: false });

    const viewerRole = await prisma.role.findFirstOrThrow({ where: { name: DEMO_ROLE, companyId } });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { roles: true, branchAccess: true } });
    expect(user.status).toBe("Active");
    expect(user.failedLoginCount).toBe(0);
    expect(user.lockedUntil).toBeNull();
    expect(user.roles.map((entry) => entry.roleId)).toEqual([viewerRole.id]);
    expect(user.branchAccess).toHaveLength(activeBranches);

    // The password was replaced; the old one no longer works.
    expect((await call("POST", "/auth/login", { email, password })).status).toBe(401);
    expect((await call("POST", "/auth/login", { email, password: newPassword })).status).toBe(201);

    const audits = await prisma.auditLog.findMany({ where: { action: "user.demo_provisioned", entityId: userId } });
    expect(audits).toHaveLength(2);
    expect(audits.map((entry) => (entry.metadata as { created: boolean }).created).sort()).toEqual([false, true]);
  });
});

export {};
