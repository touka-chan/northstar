/**
 * Stops the processes global-setup.ts spawned and shuts the embedded
 * PostgreSQL down, mirroring apps/api/test/global-teardown.ts.
 */
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const WEB_ROOT = path.resolve(__dirname, "..");
const API_ROOT = path.resolve(WEB_ROOT, "..", "api");
const TMP_DIR = path.join(WEB_ROOT, ".tmp-uitest");
const PG_PORT = Number(process.env.UI_PG_PORT ?? "5434");

interface EmbeddedPostgresInstance {
  stop: () => Promise<void>;
}

export default async function globalTeardown(): Promise<void> {
  for (const name of ["web", "api"]) {
    const pidFile = path.join(TMP_DIR, `${name}.pid`);
    try {
      if (existsSync(pidFile)) {
        const pid = Number(readFileSync(pidFile, "utf8"));
        if (pid) process.kill(pid);
      }
    } catch {
      /* already gone */
    }
    rmSync(pidFile, { force: true });
  }

  try {
    const apiRequire = createRequire(path.join(API_ROOT, "package.json"));
    const EmbeddedPostgres = (apiRequire("embedded-postgres") as { default: new (options: Record<string, unknown>) => EmbeddedPostgresInstance }).default;
    const pg = new EmbeddedPostgres({
      databaseDir: path.join(TMP_DIR, "pg"),
      user: "northstar",
      password: "northstar",
      port: PG_PORT,
      persistent: true,
      autoRehydrateSymlinks: true,
    });
    await pg.stop();
  } catch {
    /* already stopped */
  }
  await new Promise((resolve) => setTimeout(resolve, 1500));
}
