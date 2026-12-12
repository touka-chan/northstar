/**
 * Log hygiene: the raw reset token is logged only outside production, and the
 * audit test hook is inert under NODE_ENV=production. Two extra API instances
 * are spawned from the built dist on their own ports; the main e2e API stays
 * untouched.
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { AUDIT_FAIL_SENTINEL, TEST_DATABASE_URL } from "./env";

const MAIN_API = process.env.E2E_API_URL ?? "http://localhost:3101/api";
const DEV_PORT = 3102;
const PROD_PORT = 3103;
const EMAIL = "grace.uy@northstar.ph";
const ROOT = path.join(__dirname, "..");

interface Json {
  [key: string]: unknown;
}

interface Instance {
  child: ChildProcess;
  output: () => string;
}

async function call(port: number, method: string, url: string, body?: unknown, token?: string): Promise<{ status: number; json: Json }> {
  const response = await fetch(`http://localhost:${port}/api${url}`, {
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

async function login(port: number, email: string, password = "Northstar123!"): Promise<string> {
  const result = await call(port, "POST", "/auth/login", { email, password });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(
  probe: () => T | undefined | Promise<T | undefined>,
  what: string,
  timeoutMs = 15_000
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await sleep(200);
  }
}

async function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "localhost" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => resolve(true));
  });
}

async function startApi(port: number, nodeEnv: string, extra: Record<string, string> = {}): Promise<Instance> {
  if (!(await portIsFree(port))) throw new Error(`Port ${port} is already in use; refusing to start`);
  let output = "";
  const child = spawn("node", ["dist/main.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: "e2e-test-secret",
      JWT_EXPIRES_IN: "1h",
      PORT: String(port),
      LOGIN_THROTTLE_LIMIT: "200",
      NODE_ENV: nodeEnv,
      ...extra,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const instance = { child, output: () => output };
  await waitFor(
    () => {
      if (child.exitCode !== null) throw new Error(`API on ${port} exited early: ${output.slice(-800)}`);
      return output.includes("Northstar API listening") ? true : undefined;
    },
    `the API on ${port} to start`
  );
  return instance;
}

async function stopApi(instance: Instance | undefined): Promise<void> {
  const child = instance?.child;
  if (!child || child.exitCode !== null) return;
  child.kill();
  await sleep(500);
  if (child.exitCode === null && child.pid) {
    try {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: "ignore" });
    } catch {
      /* already gone */
    }
  }
}

describe("Log hygiene (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let dev: Instance | undefined;
  let prod: Instance | undefined;
  let userId: string;
  let originalHash: string;

  beforeAll(async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    userId = user.id;
    originalHash = user.passwordHash;
    dev = await startApi(DEV_PORT, "test");
    prod = await startApi(PROD_PORT, "production", { AUDIT_FAIL_SENTINEL });
  });

  afterAll(async () => {
    await stopApi(dev);
    await stopApi(prod);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: originalHash, failedLoginCount: 0, lockedUntil: null },
    });
    await prisma.$disconnect();
  });

  it("logs the reset token outside production and the reset flow works end to end", async () => {
    const start = dev!.output().length;
    expect((await call(DEV_PORT, "POST", "/auth/forgot-password", { email: EMAIL })).status).toBe(201);
    const token = await waitFor(
      () => /Password reset token for [^\s:]+: ([0-9a-f]{64})/.exec(dev!.output().slice(start))?.[1],
      "the reset token in the non-production log"
    );

    const newPassword = `New-${Date.now()}-Aa1!`;
    expect((await call(DEV_PORT, "POST", "/auth/reset-password", { token, password: newPassword })).status).toBe(201);
    expect((await call(DEV_PORT, "POST", "/auth/login", { email: EMAIL, password: newPassword })).status).toBe(201);
  });

  it("logs no reset token, link or email when NODE_ENV is production", async () => {
    const tokensBefore = await prisma.passwordResetToken.count({ where: { userId } });
    const start = prod!.output().length;
    expect((await call(PROD_PORT, "POST", "/auth/forgot-password", { email: EMAIL })).status).toBe(201);

    await waitFor(
      async () => ((await prisma.passwordResetToken.count({ where: { userId } })) > tokensBefore ? true : undefined),
      "the reset token row to be created"
    );
    await sleep(1000);
    const logged = prod!.output().slice(start);
    expect(logged).not.toMatch(/[0-9a-f]{64}/);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toMatch(/Password reset token/i);
  });

  it("ignores the audit test hook when NODE_ENV is production", async () => {
    const reason = `${AUDIT_FAIL_SENTINEL}${Date.now()}`;
    const product = await prisma.product.findFirstOrThrow({ where: { sku: "LOG-M185" } });
    const warehouse = await prisma.warehouse.findFirstOrThrow({ where: { branch: { code: "MNL" } } });
    const body = { productId: product.id, warehouseId: warehouse.id, type: "increase", quantity: 1, reason };

    const mainToken = await login(3101, "paolo.lim@northstar.ph");
    expect((await call(3101, "POST", "/inventory/adjustments", body, mainToken)).status).toBe(500);

    const prodToken = await login(PROD_PORT, "paolo.lim@northstar.ph");
    expect((await call(PROD_PORT, "POST", "/inventory/adjustments", body, prodToken)).status).toBe(201);
    const rows = await prisma.auditLog.findMany({
      where: { action: "inventory.adjusted", metadata: { path: ["reason"], equals: reason } },
    });
    expect(rows).toHaveLength(1);
  });
});

export {};
