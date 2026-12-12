/**
 * One-off demo credential rotation.
 *
 * Rotates the password of every user in the database pointed to by
 * DATABASE_URL, writes the new plaintext passwords to the git-ignored
 * .secrets/rotated-passwords.csv and revokes every session.
 *
 * Usage (from apps/api):
 *   $env:DATABASE_URL = "<connection string>"
 *   $env:NODE_ENV = "development"
 *   npx ts-node scripts/rotate-passwords.ts --confirm
 *
 * Refuses to run without NODE_ENV and --confirm.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password";

const confirmed = process.argv.includes("--confirm");
if (!process.env.NODE_ENV || !confirmed) {
  console.error("Refusing to run: set NODE_ENV and pass --confirm");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

async function main() {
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
    await prisma.$disconnect();
  });
