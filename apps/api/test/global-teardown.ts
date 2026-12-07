import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const PG_PORT = 5434;
const root = path.join(__dirname, "..");
const databaseDir = path.join(root, ".data", "test-pg");
const pidFile = path.join(root, ".data", "test-api.pid");

module.exports = async function globalTeardown() {
  try {
    const pid = Number(fs.readFileSync(pidFile, "utf8"));
    if (pid) process.kill(pid);
  } catch {
    /* already gone */
  }
  fs.rmSync(pidFile, { force: true });

  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "northstar",
    password: "northstar",
    port: PG_PORT,
    persistent: true,
    autoRehydrateSymlinks: true,
  });
  await pg.stop().catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 1500));
};
