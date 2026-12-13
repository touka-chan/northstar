/**
 * Applies pending Prisma migrations to the target database.
 *
 * Usage (from apps/api):
 *   npm run migrate:prod -- --confirm [--yes-backup-taken]
 *
 * Prompts for the connection details when DATABASE_URL is not set, prints only
 * host and database name, asks for confirmation that a backup was taken, then
 * runs `prisma migrate deploy` with DATABASE_URL in the child's environment
 * only. Never prints the connection string.
 */
import { spawn } from "node:child_process";
import readline from "node:readline";
import { describeTarget } from "./backup-lib";
import { resolveDatabaseUrl } from "./credentials";

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await new Promise<string>((resolve) => rl.question(question, resolve))).trim();
  } finally {
    rl.close();
  }
}

async function main(): Promise<number> {
  if (!process.argv.includes("--confirm")) throw new Error("Refusing to run without --confirm");

  const url = await resolveDatabaseUrl();
  console.log(`Target: ${describeTarget(url)}`);
  console.log("Take a backup first (see docs/BACKUP-RESTORE.md).");
  if (!process.argv.includes("--yes-backup-taken")) {
    const answer = await ask('Type "backup-taken" to continue: ');
    if (answer !== "backup-taken") throw new Error("Confirmation not given; no migration was run");
  }

  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const child = spawn(npx, ["prisma", "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
    shell: process.platform === "win32",
  });
  return new Promise<number>((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Migration failed");
    process.exitCode = 1;
  });
