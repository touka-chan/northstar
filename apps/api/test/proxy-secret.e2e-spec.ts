/**
 * Trusted client IP from the web proxy: the API believes x-client-ip only
 * when x-proxy-auth matches PROXY_SHARED_SECRET. Extra API instances are
 * spawned from the built dist on a free port, like trust-proxy.e2e-spec.ts.
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import net from "node:net";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { TEST_DATABASE_URL } from "./env";

const ROOT = path.join(__dirname, "..");
const PORT = 3108;
// Random per run, never printed: only used inside this spec.
const SECRET = randomBytes(24).toString("hex");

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

async function startApi(extra: Record<string, string>): Promise<Instance> {
  if (!(await portIsFree(PORT))) throw new Error(`Port ${PORT} is already in use; refusing to start`);
  let output = "";
  const child = spawn("node", ["dist/main.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: "e2e-test-secret",
      JWT_EXPIRES_IN: "1h",
      PORT: String(PORT),
      NODE_ENV: "test",
      ...extra,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr!.on("data", (chunk: Buffer) => (output += chunk.toString()));
  await waitFor(() => {
    if (child.exitCode !== null) throw new Error(`API exited early (code ${child.exitCode})`);
    return output.includes("Northstar API listening") ? true : undefined;
  }, "the API to start");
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

async function withApi(extra: Record<string, string>, run: () => Promise<void>): Promise<void> {
  const instance = await startApi(extra);
  try {
    await run();
  } finally {
    await stopApi(instance);
  }
}

async function post(headers: Record<string, string>, email: string, password: string): Promise<number> {
  const response = await fetch(`http://localhost:${PORT}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ email, password }),
  });
  return response.status;
}

const wrongWith = (headers: Record<string, string>) =>
  post(headers, `nobody-${Date.now()}-${Math.random()}@example.invalid`, "wrong-password");

describe("Proxy shared secret (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  const latestSessionIp = async () => {
    const session = await prisma.session.findFirstOrThrow({
      where: { user: { email: "paolo.lim@northstar.ph" } },
      orderBy: { createdAt: "desc" },
    });
    return session.ip;
  };

  it("uses separate throttle buckets per signed x-client-ip", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET }, async () => {
      const signed = (ip: string) => ({ "x-proxy-auth": SECRET, "x-client-ip": ip });
      for (let index = 0; index < 5; index += 1) {
        expect(await wrongWith(signed("198.51.100.10"))).toBe(401);
      }
      expect(await wrongWith(signed("198.51.100.10"))).toBe(429);
      expect(await wrongWith(signed("198.51.100.11"))).toBe(401);
    });
  });

  it("stores the signed client IP on the session", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET }, async () => {
      expect(
        await post({ "x-proxy-auth": SECRET, "x-client-ip": "203.0.113.40" }, "paolo.lim@northstar.ph", "Northstar123!")
      ).toBe(201);
      expect(await latestSessionIp()).toBe("203.0.113.40");
    });
  });

  it("ignores x-client-ip with a wrong or missing secret, keeping the connection IP", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET }, async () => {
      expect(await post({}, "paolo.lim@northstar.ph", "Northstar123!")).toBe(201);
      const connectionIp = await latestSessionIp();
      expect(connectionIp).toBeTruthy();
      expect(connectionIp).not.toBe("203.0.113.41");

      expect(
        await post({ "x-proxy-auth": "wrong-secret-value", "x-client-ip": "203.0.113.41" }, "paolo.lim@northstar.ph", "Northstar123!")
      ).toBe(201);
      expect(await latestSessionIp()).toBe(connectionIp);

      expect(
        await post({ "x-client-ip": "203.0.113.42" }, "paolo.lim@northstar.ph", "Northstar123!")
      ).toBe(201);
      expect(await latestSessionIp()).toBe(connectionIp);
    });
  });

  it("keeps one throttle bucket when the secret is wrong", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET }, async () => {
      for (let index = 0; index < 5; index += 1) {
        expect(await wrongWith({ "x-proxy-auth": "wrong-secret-value", "x-client-ip": `192.0.2.${index + 1}` })).toBe(401);
      }
      expect(await wrongWith({ "x-proxy-auth": "wrong-secret-value", "x-client-ip": "192.0.2.99" })).toBe(429);
    });
  });

  it("ignores an invalid x-client-ip even with the correct secret", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET }, async () => {
      const headers = { "x-proxy-auth": SECRET, "x-client-ip": "not-an-ip" };
      for (let index = 0; index < 5; index += 1) {
        expect(await wrongWith(headers)).toBe(401);
      }
      expect(await wrongWith(headers)).toBe(429);
      expect(await wrongWith({ "x-proxy-auth": SECRET, "x-client-ip": "198.51.100.12" })).toBe(401);
      // A comma-separated value is not a single IP, so it falls back to the
      // connection bucket, which is already exhausted.
      expect(await wrongWith({ "x-proxy-auth": SECRET, "x-client-ip": "198.51.100.13, 198.51.100.14" })).toBe(429);
    });
  });

  it("ignores the proxy headers entirely when the secret is unset", async () => {
    await withApi({}, async () => {
      for (let index = 0; index < 5; index += 1) {
        expect(await wrongWith({ "x-proxy-auth": SECRET, "x-client-ip": `172.16.0.${index + 1}` })).toBe(401);
      }
      expect(await wrongWith({ "x-proxy-auth": SECRET, "x-client-ip": "172.16.0.99" })).toBe(429);
    });
  });

  it("keeps TRUST_PROXY_HOPS=1 behaviour when the proxy headers are absent", async () => {
    await withApi({ PROXY_SHARED_SECRET: SECRET, TRUST_PROXY_HOPS: "1" }, async () => {
      for (let index = 0; index < 5; index += 1) {
        expect(await wrongWith({ "x-forwarded-for": "198.51.100.20" })).toBe(401);
      }
      expect(await wrongWith({ "x-forwarded-for": "198.51.100.20" })).toBe(429);
      expect(await wrongWith({ "x-forwarded-for": "198.51.100.21" })).toBe(401);
    });
  });

  it("refuses to start with a too-short secret and never prints it", async () => {
    const shortValue = "too-short-secret";
    const child = spawn("node", ["dist/main.js"], {
      cwd: ROOT,
      env: {
        ...process.env,
        DATABASE_URL: TEST_DATABASE_URL,
        JWT_SECRET: "e2e-test-secret",
        PORT: String(PORT),
        NODE_ENV: "test",
        PROXY_SHARED_SECRET: shortValue,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout!.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr!.on("data", (chunk: Buffer) => (output += chunk.toString()));
    const code = await waitFor(
      () => (child.exitCode !== null ? child.exitCode : undefined),
      "the API to reject the short secret",
      30_000
    );
    expect(code).not.toBe(0);
    expect(output).toContain("PROXY_SHARED_SECRET must be at least 32 characters");
    expect(output).not.toContain(shortValue);
  });
});

export {};
