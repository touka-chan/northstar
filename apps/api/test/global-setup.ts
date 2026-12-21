import EmbeddedPostgres from "embedded-postgres";
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { AUDIT_FAIL_SENTINEL } from "./env";

const PG_PORT = 5434;
const API_PORT = 3101;
const root = path.join(__dirname, "..");
const databaseDir = path.join(root, ".data", "test-pg");
const pidFile = path.join(root, ".data", "test-api.pid");

module.exports = async function globalSetup() {
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "northstar",
    password: "northstar",
    port: PG_PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });

  if (!fs.existsSync(path.join(databaseDir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  await pg.createDatabase("northstar_test").catch(() => undefined);

  const env = {
    ...process.env,
    DATABASE_URL: `postgresql://northstar:northstar@localhost:${PG_PORT}/northstar_test?schema=public`,
    JWT_SECRET: "e2e-test-secret",
    JWT_EXPIRES_IN: "1h",
    PORT: String(API_PORT),
    LOGIN_THROTTLE_LIMIT: "200",
    THROTTLE_LIMIT: "2000",
    AUDIT_FAIL_SENTINEL,
  };
  execSync("npx prisma generate", { env, stdio: "inherit", cwd: root });
  execSync("npx prisma migrate deploy", { env, stdio: "inherit", cwd: root });
  execSync("npx ts-node prisma/seed.ts", { env, stdio: "inherit", cwd: root });
  execSync("npm run build", { env, stdio: "inherit", cwd: root });

  const api = spawn("node", ["dist/main.js"], { env, cwd: root, detached: true, stdio: "ignore" });
  api.unref();
  fs.writeFileSync(pidFile, String(api.pid));

  // Wait for the API to answer before any test runs.
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      const response = await fetch(`http://localhost:${API_PORT}/api/health`);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error("API did not start for the e2e tests");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};
