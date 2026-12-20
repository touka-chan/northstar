/**
 * Creates or updates the read-only demo account (role "Demo Viewer") in the
 * database. Safe to re-run: an existing account gets a new password, is set
 * Active and unlocked, and keeps exactly the Demo Viewer role and access to
 * every active branch.
 *
 * Usage (from apps/api):
 *   npm run demo:user -- --confirm [--confirm-database-name <database name>]
 *
 * Prompts, in order: database host/port/name/user/password (only when
 * DATABASE_URL is not set), the database name confirmation, the demo account
 * email, and the demo password twice (hidden, 12+ characters). The password is
 * only ever read from the hidden prompt - never from an argument or a file.
 * Only the target host and database name are printed, never the URL.
 */
import "dotenv/config";
import readline from "node:readline";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password";
import { promptHidden, resolveDatabaseUrl } from "./credentials";
import { databaseName, describeTarget } from "./backup-lib";

export const DEMO_ROLE = "Demo Viewer";
export const DEMO_EMPLOYEE_NO = "DEMO-VIEWER";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 12;

export interface DemoUserResult {
  email: string;
  role: string;
  /** Active branches the account can access after the run. */
  branchesGranted: number;
  created: boolean;
}

type Db = PrismaClient;

/**
 * The non-interactive core: idempotent, one transaction, audit inside it.
 * Exported so e2e tests can call it without prompts.
 */
export async function provisionDemoUser(
  prisma: Db,
  input: { email: string; password: string }
): Promise<DemoUserResult> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) throw new Error("The demo account email is not a valid email address");
  if (input.password.length < MIN_PASSWORD) {
    throw new Error(`The demo password must be at least ${MIN_PASSWORD} characters`);
  }

  const role = await prisma.role.findFirst({
    where: { name: DEMO_ROLE },
    orderBy: { companyId: "asc" },
  });
  if (!role) {
    throw new Error(
      `The "${DEMO_ROLE}" role does not exist. Apply the 20261221100000_demo_viewer_role migration first.`
    );
  }
  const branches = await prisma.branch.findMany({
    where: { companyId: role.companyId, status: "Active" },
    select: { id: true },
    orderBy: { code: "asc" },
  });
  if (branches.length === 0) throw new Error("The company has no active branches to grant");
  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { email } });

    // Only ever this account: update in place (also an unlock) or create it.
    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: { passwordHash, status: "Active", failedLoginCount: 0, lockedUntil: null },
        })
      : await tx.user.create({
          data: { companyId: role.companyId, email, passwordHash },
        });

    // Exactly the Demo Viewer role, replacing whatever was there.
    await tx.userRole.deleteMany({ where: { userId: user.id } });
    await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });

    // Company-wide: every active branch, without duplicate rows.
    const granted = await tx.userBranchAccess.createMany({
      data: branches.map((branch) => ({ userId: user.id, branchId: branch.id })),
      skipDuplicates: true,
    });

    // The visible display name comes from the employee record ("Demo Viewer"
    // in the UI); keep it in sync when the account already has one.
    await tx.employee.upsert({
      where: { userId: user.id },
      create: {
        companyId: role.companyId,
        userId: user.id,
        branchId: branches[0].id,
        employeeNo: DEMO_EMPLOYEE_NO,
        firstName: "Demo",
        lastName: "Viewer",
        position: "Read-only demo",
        status: "Active",
      },
      update: { firstName: "Demo", lastName: "Viewer", status: "Active" },
    });

    await tx.auditLog.create({
      data: {
        action: "user.demo_provisioned",
        entityType: "User",
        entityId: user.id,
        metadata: { created: !existing, branchesGranted: granted.count },
      },
    });

    return {
      email,
      role: role.name,
      branchesGranted: await tx.userBranchAccess.count({ where: { userId: user.id } }),
      created: !existing,
    };
  });
}

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await new Promise<string>((resolve) => rl.question(question, resolve))).trim();
  } finally {
    rl.close();
  }
}

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main(): Promise<void> {
  if (!process.argv.includes("--confirm")) throw new Error("Refusing to run without --confirm");

  const connectionString = await resolveDatabaseUrl();
  console.log(`Target: ${describeTarget(connectionString)}`);
  const expected = databaseName(connectionString);
  const supplied = argument("--confirm-database-name") ?? (await ask(`Type the database name (${expected}) to continue: `));
  if (supplied !== expected) throw new Error("Database name confirmation did not match; no change was made");

  const email = await ask("Demo account email: ");
  if (!EMAIL_PATTERN.test(email)) throw new Error("Enter a valid email address");

  const password = await promptHidden("Demo account password (12+ characters): ");
  if (password.length < MIN_PASSWORD) throw new Error(`The demo password must be at least ${MIN_PASSWORD} characters`);
  const repeated = await promptHidden("Repeat the demo password: ");
  if (password !== repeated) throw new Error("The demo passwords do not match");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const result = await provisionDemoUser(prisma, { email, password });
    console.log("");
    console.log(`Demo account ${result.created ? "created" : "updated"}.`);
    console.log(`Email: ${result.email}`);
    console.log(`Role: ${result.role}`);
    console.log(`Branches granted: ${result.branchesGranted}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
