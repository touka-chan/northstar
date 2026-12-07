/**
 * Starts the embedded PostgreSQL used by the e2e tests (port 5434,
 * .data/test-pg). Useful for inspecting the test database or applying
 * migrations to it. Keep it running in its own terminal.
 *
 * Usage: npm run db:test
 */
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const PORT = 5434;
const databaseDir = path.resolve(".data/test-pg");

async function main() {
  const firstRun = !fs.existsSync(path.join(databaseDir, "PG_VERSION"));
  fs.mkdirSync(databaseDir, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "northstar",
    password: "northstar",
    port: PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });
  if (firstRun) await pg.initialise();
  await pg.start();
  await pg.createDatabase("northstar_test").catch(() => undefined);
  console.log(`Test database ready: postgresql://northstar:northstar@localhost:${PORT}/northstar_test`);
  console.log("Press Ctrl+C to stop.");
  const shutdown = async () => {
    await pg.stop().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  setInterval(() => undefined, 60_000);
}

void main();
