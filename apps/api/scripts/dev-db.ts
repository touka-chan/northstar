/**
 * Local development database without Docker or admin rights.
 *
 * Runs an embedded PostgreSQL on the port in .env (default 5432) with data in
 * .data/pg (gitignored). On machines with Docker, `docker compose up -d` is
 * still the preferred option.
 *
 * Usage: npm run db:dev   (keep it running in its own terminal)
 */
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PGPORT ?? 5432);
const databaseDir = path.resolve(".data/pg");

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
  await pg.createDatabase("northstar").catch(() => undefined);

  console.log(
    `Northstar dev database ready: postgresql://northstar:northstar@localhost:${PORT}/northstar`
  );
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
