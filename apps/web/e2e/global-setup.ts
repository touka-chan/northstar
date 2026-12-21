/**
 * Boots the local stack for the UI tests, mirroring apps/api/test/global-setup.ts:
 * embedded PostgreSQL (dedicated data dir under .tmp-uitest, fresh database
 * per run) -> migrate + seed -> API build + spawn -> web build + spawn.
 * Ports are chosen by scripts/test-ui.mjs and passed through the environment,
 * so the suite never touches the dev stack on 3010/3011.
 */
import { execSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const WEB_ROOT = path.resolve(__dirname, "..");
const API_ROOT = path.resolve(WEB_ROOT, "..", "api");
const TMP_DIR = path.join(WEB_ROOT, ".tmp-uitest");
const PG_DIR = path.join(TMP_DIR, "pg");
const DB_NAME = "northstar_uitest";

const PG_PORT = Number(process.env.UI_PG_PORT ?? "5434");
const API_PORT = process.env.UI_API_PORT ?? "3101";
const WEB_PORT = process.env.UI_WEB_PORT ?? "3100";
const COOKIE_MODE = process.env.UI_COOKIE_MODE === "1";

const DATABASE_URL = `postgresql://northstar:northstar@localhost:${PG_PORT}/${DB_NAME}?schema=public`;
const apiRequire = createRequire(path.join(API_ROOT, "package.json"));

interface EmbeddedPostgresInstance {
  initialise: () => Promise<void>;
  start: () => Promise<void>;
  createDatabase: (name: string) => Promise<void>;
}

async function waitFor(url: string, label: string): Promise<void> {
  const deadline = Date.now() + 180_000;
  for (;;) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error(`${label} did not start at ${url}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

export default async function globalSetup(): Promise<void> {
  mkdirSync(TMP_DIR, { recursive: true });

  // The embedded PostgreSQL binary ships with the API's devDependencies.
  const EmbeddedPostgres = (apiRequire("embedded-postgres") as { default: new (options: Record<string, unknown>) => EmbeddedPostgresInstance }).default;
  const pgAdmin = apiRequire("pg") as { Client: new (options: { connectionString: string }) => { connect: () => Promise<void>; query: (text: string) => Promise<unknown>; end: () => Promise<void> } };

  const pg = new EmbeddedPostgres({
    databaseDir: PG_DIR,
    user: "northstar",
    password: "northstar",
    port: PG_PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });
  if (!existsSync(path.join(PG_DIR, "PG_VERSION"))) await pg.initialise();
  await pg.start();

  // Clean database per run (the data dir itself is reused between runs).
  const admin = new pgAdmin.Client({
    connectionString: `postgresql://northstar:northstar@localhost:${PG_PORT}/postgres`,
  });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${DB_NAME}"`);
  await admin.end();

  const apiEnv = {
    ...process.env,
    DATABASE_URL,
    JWT_SECRET: "e2e-test-secret",
    JWT_EXPIRES_IN: "1h",
    LOGIN_THROTTLE_LIMIT: "200",
    // The UI suite shares one API process and reloads many pages, so the
    // per-route default (120/min) would throttle it. Production keeps 120.
    THROTTLE_LIMIT: "2000",
  };
  execSync("npx prisma generate", { env: apiEnv, stdio: "inherit", cwd: API_ROOT });
  execSync("npx prisma migrate deploy", { env: apiEnv, stdio: "inherit", cwd: API_ROOT });
  execSync("npx ts-node prisma/seed.ts", { env: apiEnv, stdio: "inherit", cwd: API_ROOT });
  execSync("npm run build", { env: apiEnv, stdio: "inherit", cwd: API_ROOT });

  const api = spawn("node", ["dist/main.js"], {
    // The browser calls the API cross-origin from the web port; without this
    // the API's default CORS origin (localhost:3000) blocks login and the
    // web app silently falls back to demo mode.
    env: { ...apiEnv, PORT: API_PORT, CORS_ORIGIN: `http://localhost:${WEB_PORT}` },
    cwd: API_ROOT,
    detached: true,
    stdio: "ignore",
  });
  api.unref();
  writeFileSync(path.join(TMP_DIR, "api.pid"), String(api.pid));
  await waitFor(`http://localhost:${API_PORT}/api/health`, "API");

  // A Demo Viewer account for the read-only UI test, created at runtime only:
  // no user or password is committed. It reuses the seeded admin's password
  // hash (so the spec signs in with the known seed password) and its generated
  // email is written to the gitignored temp folder.
  const { PrismaClient } = apiRequire("@prisma/client") as {
    PrismaClient: new (options: { adapter: unknown }) => {
      user: {
        findUniqueOrThrow: (args: unknown) => Promise<{ id: string; companyId: string; passwordHash: string }>;
        create: (args: unknown) => Promise<{ id: string }>;
      };
      role: { findFirstOrThrow: (args: unknown) => Promise<{ id: string }> };
      branch: { findMany: (args: unknown) => Promise<{ id: string }[]> };
      $disconnect: () => Promise<void>;
    };
  };
  const { PrismaPg } = apiRequire("@prisma/adapter-pg") as { PrismaPg: new (options: { connectionString: string }) => unknown };
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });
  try {
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: "paolo.lim@northstar.ph" } });
    const role = await prisma.role.findFirstOrThrow({ where: { name: "Demo Viewer", companyId: admin.companyId } });
    const branches = await prisma.branch.findMany({ where: { companyId: admin.companyId }, select: { id: true } });
    const email = `demo.viewer.${Date.now()}@northstar.ph`;
    await prisma.user.create({
      data: {
        companyId: admin.companyId,
        email,
        passwordHash: admin.passwordHash,
        roles: { create: [{ roleId: role.id }] },
        branchAccess: { create: branches.map((branch) => ({ branchId: branch.id })) },
      },
    });
    writeFileSync(path.join(TMP_DIR, "demo-viewer.json"), JSON.stringify({ email }));
  } finally {
    await prisma.$disconnect();
  }

  // Build the web app for the selected auth mode (NEXT_PUBLIC_* are inlined
  // at build time), then serve the production build.
  const webBuildEnv = COOKIE_MODE
    ? { ...process.env, NEXT_PUBLIC_COOKIE_AUTH: "1", NEXT_PUBLIC_API_URL: "" }
    : { ...process.env, NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}/api`, NEXT_PUBLIC_COOKIE_AUTH: "" };
  execSync("npm run build", { env: webBuildEnv, stdio: "inherit", cwd: WEB_ROOT });

  const web = spawn(process.execPath, [path.join(WEB_ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", WEB_PORT], {
    env: COOKIE_MODE
      ? { ...process.env, NEXT_PUBLIC_COOKIE_AUTH: "1", API_UPSTREAM_URL: `http://localhost:${API_PORT}/api` }
      : { ...process.env },
    cwd: WEB_ROOT,
    detached: true,
    stdio: "ignore",
  });
  web.unref();
  writeFileSync(path.join(TMP_DIR, "web.pid"), String(web.pid));
  await waitFor(`http://localhost:${WEB_PORT}/login`, "Web app");
}
