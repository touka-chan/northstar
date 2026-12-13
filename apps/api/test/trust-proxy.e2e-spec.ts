/**
 * Trust proxy: TRUST_PROXY_HOPS controls whether req.ip (throttler,
 * Session.ip) is the client or the proxy. Extra API instances are spawned
 * from the built dist on their own ports, like log-hygiene.e2e-spec.ts.
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";

const ROOT = path.join(__dirname, "..");
const UNSET_PORT = 3104;
const HOPS_PORT = 3105;
const SPOOF_PORT = 3106;
const INVALID_PORT = 3107;

interface Instance {
  child: ChildProcess;
  output: () => string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(probe: () => T | undefined | Promise<T | undefined>, what: string, timeoutMs = 20_000): Promise<T> {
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

async function startApi(port: number, extra: Record<string, string>): Promise<Instance> {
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
      NODE_ENV: "test",
      ...extra,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`API on ${port} exited early (code ${child.exitCode})`);
    return output.includes("Northstar API listening") ? true : undefined;
  }, `the API on ${port} to start`);
  return { child, output: () => output };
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

async function wrongLoginFrom(port: number, forwardedFor: string): Promise<number> {
  const response = await fetch(`http://localhost:${port}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": forwardedFor },
    body: JSON.stringify({ email: `nobody-${Date.now()}-${Math.random()}@example.invalid`, password: "wrong-password" }),
  });
  return response.status;
}

async function loginFrom(port: number, forwardedFor: string, email: string, password: string): Promise<number> {
  const response = await fetch(`http://localhost:${port}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": forwardedFor },
    body: JSON.stringify({ email, password }),
  });
  return response.status;
}

describe("Trust proxy (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let unset: Instance | undefined;
  let hops: Instance | undefined;
  let spoof: Instance | undefined;

  beforeAll(async () => {
    unset = await startApi(UNSET_PORT, {});
    hops = await startApi(HOPS_PORT, { TRUST_PROXY_HOPS: "1" });
    spoof = await startApi(SPOOF_PORT, { TRUST_PROXY_HOPS: "1" });
  });

  afterAll(async () => {
    await stopApi(unset);
    await stopApi(hops);
    await stopApi(spoof);
    await prisma.$disconnect();
  });

  it("shares one throttle bucket when TRUST_PROXY_HOPS is unset", async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      statuses.push(await wrongLoginFrom(UNSET_PORT, `198.51.100.${index + 1}`));
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401]);
    expect(await wrongLoginFrom(UNSET_PORT, "198.51.100.99")).toBe(429);
  });

  it("uses separate throttle buckets per forwarded IP and stores it on the session", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect(await wrongLoginFrom(HOPS_PORT, "203.0.113.10")).toBe(401);
    }
    expect(await wrongLoginFrom(HOPS_PORT, "203.0.113.10")).toBe(429);
    expect(await wrongLoginFrom(HOPS_PORT, "203.0.113.20")).toBe(401);

    const clientIp = "203.0.113.30";
    expect(await loginFrom(HOPS_PORT, clientIp, "paolo.lim@northstar.ph", "Northstar123!")).toBe(201);
    const session = await prisma.session.findFirstOrThrow({
      where: { user: { email: "paolo.lim@northstar.ph" } },
      orderBy: { createdAt: "desc" },
    });
    expect(session.ip).toBe(clientIp);
  });

  it("ignores a spoofed leftmost X-Forwarded-For entry with one trusted hop", async () => {
    for (let index = 0; index < 5; index += 1) {
      expect(await wrongLoginFrom(SPOOF_PORT, `10.0.0.${index + 1}, 192.0.2.50`)).toBe(401);
    }
    // Same trusted rightmost entry, different spoofed leftmost: still throttled.
    expect(await wrongLoginFrom(SPOOF_PORT, "10.9.9.9, 192.0.2.50")).toBe(429);
    // A different rightmost entry is a different client.
    expect(await wrongLoginFrom(SPOOF_PORT, "10.9.9.9, 192.0.2.51")).toBe(401);
  });

  it("refuses to start with an invalid TRUST_PROXY_HOPS", async () => {
    for (const value of ["abc", "-1"]) {
      const child = spawn("node", ["dist/main.js"], {
        cwd: ROOT,
        env: {
          ...process.env,
          DATABASE_URL: TEST_DATABASE_URL,
          JWT_SECRET: "e2e-test-secret",
          PORT: String(INVALID_PORT),
          NODE_ENV: "test",
          TRUST_PROXY_HOPS: value,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      child.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
      child.stderr!.on("data", (chunk: Buffer) => (output += chunk.toString()));
      const code = await waitFor(
        () => (child.exitCode !== null ? child.exitCode : undefined),
        `the API to reject TRUST_PROXY_HOPS=${value}`,
        30_000
      );
      expect(code).not.toBe(0);
      expect(output).toContain("TRUST_PROXY_HOPS must be a non-negative integer");
    }
  });
});

export {};
