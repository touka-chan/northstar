/**
 * Per-account login lockout, layered on top of the unchanged per-IP throttle.
 * Black-box HTTP against the built API + embedded PostgreSQL from global setup.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password";
import { LOGIN_LOCKOUT } from "../src/auth/login-lockout";
import { TEST_DATABASE_URL } from "./env";

const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";
const EMAIL = "rafael.villanueva@northstar.ph";

interface Json {
  [key: string]: unknown;
}

async function call(method: string, url: string, body?: unknown): Promise<{ status: number; json: Json }> {
  const response = await fetch(BASE + url, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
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

const wrong = () => randomBytes(8).toString("hex");

describe("Login lockout (e2e)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }) });
  let userId: string;
  let password: string;
  let originalHash: string;

  const login = (candidate: string) => call("POST", "/auth/login", { email: EMAIL, password: candidate });
  const state = () =>
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { failedLoginCount: true, lockedUntil: true },
    });
  const reset = () =>
    prisma.user.update({ where: { id: userId }, data: { failedLoginCount: 0, lockedUntil: null } });
  const failNTimes = async (count: number) => {
    for (let index = 0; index < count; index += 1) expect((await login(wrong())).status).toBe(401);
  };

  beforeAll(async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    userId = user.id;
    originalHash = user.passwordHash;
    password = randomBytes(18).toString("base64url");
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(password), failedLoginCount: 0, lockedUntil: null },
    });
  });

  afterAll(async () => {
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: originalHash, failedLoginCount: 0, lockedUntil: null },
    });
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await reset();
  });

  it("locks at 5 failures and rejects the correct 6th attempt like a wrong password", async () => {
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts);
    const locked = await state();
    expect(locked.failedLoginCount).toBe(LOGIN_LOCKOUT.maxFailedAttempts);
    expect(locked.lockedUntil).not.toBeNull();

    const correct = await login(password);
    const bad = await login(wrong());
    expect(correct.status).toBe(401);
    expect(correct.json).toEqual(bad.json);
  });

  it("returns an identical status and body for an unknown email and a locked account", async () => {
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts);
    const locked = await login(password);
    const unknown = await call("POST", "/auth/login", {
      email: `nobody-${randomBytes(6).toString("hex")}@example.invalid`,
      password,
    });
    expect(locked.status).toBe(401);
    expect(unknown.status).toBe(locked.status);
    expect(unknown.json).toEqual(locked.json);
  });

  it("starts a fresh count after the lock expires", async () => {
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts);
    expect((await login(password)).status).toBe(401);
    await prisma.user.update({ where: { id: userId }, data: { lockedUntil: new Date(Date.now() - 1000) } });

    expect((await login(password)).status).toBe(201);
    expect(await state()).toEqual({ failedLoginCount: 0, lockedUntil: null });
  });

  it("resets the counter on a successful login before the threshold", async () => {
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts - 1);
    expect((await login(password)).status).toBe(201);
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts - 1);

    expect(await state()).toEqual({ failedLoginCount: LOGIN_LOCKOUT.maxFailedAttempts - 1, lockedUntil: null });
    expect((await login(password)).status).toBe(201);
  });

  it("locks under parallel wrong attempts without passing the threshold", async () => {
    const attempts = await Promise.all(Array.from({ length: 10 }, () => login(wrong())));
    expect(attempts.every((entry) => entry.status === 401)).toBe(true);
    const locked = await state();
    expect(locked.failedLoginCount).toBe(LOGIN_LOCKOUT.maxFailedAttempts);
    expect(locked.lockedUntil).not.toBeNull();
    expect((await login(password)).status).toBe(401);
  });

  it("does not extend the lock while the account is already locked", async () => {
    await failNTimes(LOGIN_LOCKOUT.maxFailedAttempts);
    const first = (await state()).lockedUntil;
    await login(password);
    await login(wrong());
    await login(wrong());
    expect((await state()).lockedUntil).toEqual(first);
  });
});

export {};
