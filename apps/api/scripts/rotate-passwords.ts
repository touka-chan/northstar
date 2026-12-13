/**
 * One-off demo credential rotation.
 *
 * Rotates the password of every user in the database pointed to by
 * DATABASE_URL, writes the new plaintext passwords to the git-ignored
 * .secrets/rotated-passwords.csv and revokes every session.
 *
 * Usage (from apps/api):
 *   $env:NODE_ENV = "production"
 *   npx ts-node scripts/rotate-passwords.ts --confirm --confirm-database-name <database name>
 *
 * Refuses to run without NODE_ENV and --confirm, prints the target host and
 * database name, and requires the database name to be confirmed (flag or prompt).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password";
import { resolveDatabaseUrl } from "./credentials";
import { databaseName, describeTarget } from "./backup-lib";

const confirmed = process.argv.includes("--confirm");
if (!process.env.NODE_ENV || !confirmed) {
  console.error("Refusing to run: set NODE_ENV and pass --confirm");
  process.exit(1);
}

let prisma: PrismaClient | undefined;

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await new Promise<string>((resolve) => rl.question(question, resolve))).trim();
  } finally {
    rl.close();
  }
}

async function main() {
  const connectionString = await resolveDatabaseUrl();
  console.log(`Target: ${describeTarget(connectionString)}`);
  const expected = databaseName(connectionString);
  const supplied = argument("--confirm-database-name") ?? (await ask(`Type the database name (${expected}) to continue: `));
  if (supplied !== expected) {
    throw new Error("Database name confirmation did not match; no change was made");
  }

  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const users = await prisma.user.findMany({ select: { email: true }, orderBy: { email: "asc" } });
  if (users.length === 0) {
    console.log("users updated: 0");
    console.log("sessions revoked: 0");
    return;
  }

  const rotated = users.map((user) => ({
    email: user.email,
    password: randomBytes(18).toString("base64url"), // 24 characters
  }));
  const hashed = await Promise.all(
    rotated.map(async (entry) => ({ ...entry, hash: await hashPassword(entry.password) }))
  );

  const result = await prisma.$transaction(async (tx) => {
    for (const entry of hashed) {
      await tx.user.update({
        where: { email: entry.email },
        data: { passwordHash: entry.hash, failedLoginCount: 0, lockedUntil: null },
      });
    }
    const sessions = await tx.session.updateMany({
      where: { revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { users: hashed.length, sessions: sessions.count };
  });

  const secretsDir = path.resolve(".secrets");
  fs.mkdirSync(secretsDir, { recursive: true });
  const csv = ["email,password", ...rotated.map((entry) => `${entry.email},${entry.password}`)].join("\n") + "\n";
  fs.writeFileSync(path.join(secretsDir, "rotated-passwords.csv"), csv, { encoding: "utf8", mode: 0o600 });

  console.log(`users updated: ${result.users}`);
  console.log(`sessions revoked: ${result.sessions}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma?.$disconnect();
  });
