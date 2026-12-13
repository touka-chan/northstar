/**
 * rotate-passwords: prints the target (host and database only), requires the
 * database name to be confirmed, and never prints the password or the URL.
 * Runs against a scratch database on the embedded PostgreSQL.
 */
import { execSync } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { TEST_DATABASE_URL } from "./env";

jest.setTimeout(300_000);

const ROOT = path.join(__dirname, "..");
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const SCRATCH = `rot_${RUN}`;
const WORKDIR = path.join(ROOT, ".data", `rotate-test-${RUN}`);
const SCRIPT = path.join(ROOT, "scripts", "rotate-passwords.ts");

const urlFor = (database: string, password = "northstar") => {
  const url = new URL(TEST_DATABASE_URL);
  url.username = "northstar";
  url.password = password;
  url.pathname = `/${database}`;
  return url.toString();
};

interface RunResult {
  status: number;
  output: string;
}

function runRotate(databaseUrl: string, args: string[]): RunResult {
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
  };
  delete env.BACKUP_PASSPHRASE;
  try {
    const output = execSync(`npx ts-node "${SCRIPT}" --confirm ${args.join(" ")}`, {
      cwd: WORKDIR,
      env,
      encoding: "utf8",
      stdio: "pipe",
    });
    return { status: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return { status: failure.status ?? 1, output: `${failure.stdout ?? ""}${failure.stderr ?? ""}` };
  }
}

describe("Rotate passwords confirmation (e2e)", () => {
  let admin: Client;
  let scratch: Client;
  let firstHash = "";

  beforeAll(async () => {
    admin = new Client({ connectionString: urlFor("postgres") });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${SCRATCH}"`);

    const env = { ...process.env, DATABASE_URL: urlFor(SCRATCH) };
    execSync("npx prisma migrate deploy", { cwd: ROOT, env, stdio: "pipe" });
    execSync("npx ts-node prisma/seed.ts", { cwd: ROOT, env, stdio: "pipe" });

    await fs.mkdir(WORKDIR, { recursive: true });
    scratch = new Client({ connectionString: urlFor(SCRATCH) });
    await scratch.connect();
    firstHash = (await scratch.query<{ passwordHash: string }>(`SELECT "passwordHash" FROM "User" ORDER BY email LIMIT 1`)).rows[0].passwordHash;
  });

  afterAll(async () => {
    await scratch?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${SCRATCH}" WITH (FORCE)`);
    await admin?.end();
    await fs.rm(WORKDIR, { recursive: true, force: true });
  });

  it("refuses and changes nothing when the database name does not match", async () => {
    const result = runRotate(urlFor(SCRATCH), ["--confirm-database-name", "definitely_wrong"]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("no change was made");
    expect(result.output).toContain(`host localhost, database ${SCRATCH}`);
    expect(result.output).not.toContain("postgresql://");
    expect(result.output).not.toContain("northstar:northstar@");
    const hash = (await scratch.query<{ passwordHash: string }>(`SELECT "passwordHash" FROM "User" ORDER BY email LIMIT 1`)).rows[0].passwordHash;
    expect(hash).toBe(firstHash);
    await expect(fs.stat(path.join(WORKDIR, ".secrets", "rotated-passwords.csv"))).rejects.toThrow();
  });

  it("proceeds when the database name matches", async () => {
    const result = runRotate(urlFor(SCRATCH), ["--confirm-database-name", SCRATCH]);
    expect(result.status).toBe(0);
    expect(result.output).toContain(`host localhost, database ${SCRATCH}`);
    expect(result.output).toMatch(/users updated: \d+/);
    expect(result.output).not.toContain("postgresql://");
    expect(result.output).not.toContain("northstar:northstar@");
    const hash = (await scratch.query<{ passwordHash: string }>(`SELECT "passwordHash" FROM "User" ORDER BY email LIMIT 1`)).rows[0].passwordHash;
    expect(hash).not.toBe(firstHash);
    await expect(fs.stat(path.join(WORKDIR, ".secrets", "rotated-passwords.csv"))).resolves.toBeTruthy();
  });

  it("never prints a distinctive password, even when the connection fails", async () => {
    const fakePassword = "DiStInCtIvE-fake-pw-42";
    const result = runRotate(urlFor(SCRATCH, fakePassword), ["--confirm-database-name", SCRATCH]);
    expect(result.status).not.toBe(0);
    expect(result.output).not.toContain(fakePassword);
    expect(result.output).not.toContain(encodeURIComponent(fakePassword));
    expect(result.output).not.toContain("postgresql://");
  });
});

export {};
