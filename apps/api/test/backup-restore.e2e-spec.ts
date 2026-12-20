/**
 * Backup and restore against the embedded PostgreSQL, on scratch databases
 * only (the main test database is used just to create them).
 * Covers: exact round-trip (row counts and content checksums), non-empty target
 * refusal, tampered file, migration mismatch, encrypted round-trip with a wrong
 * passphrase, and atomic rollback on a mid-restore failure.
 */
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { primaryKeyColumns, quoteIdentifier } from "../scripts/backup-lib";
import { TEST_DATABASE_URL } from "./env";

jest.setTimeout(600_000);

const ROOT = path.join(__dirname, "..");
const RUN = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const SRC = `bk_src_${RUN}`;
const DST = `bk_dst_${RUN}`;
const ATOMIC = `bk_atomic_${RUN}`;
const PASSPHRASE = randomBytes(16).toString("hex");
const OUT_DIR = path.join(ROOT, ".backups", `test-${RUN}`);

const urlFor = (database: string) => {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${database}`;
  return url.toString();
};

interface RunResult {
  status: number;
  output: string;
}

/** Runs a script and scrubs connection strings from any output. */
function run(command: string, database: string, extra: Record<string, string> = {}): RunResult {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), DATABASE_URL: urlFor(database), ...extra };
  try {
    const output = execSync(command, { cwd: ROOT, env, encoding: "utf8", stdio: "pipe" });
    return { status: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    const raw = `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
    return { status: failure.status ?? 1, output: raw.split(env.DATABASE_URL).join("<db>") };
  }
}

async function createDatabase(admin: Client, name: string): Promise<void> {
  await admin.query(`CREATE DATABASE ${quoteIdentifier(name)}`);
}

async function connect(database: string): Promise<Client> {
  const client = new Client({ connectionString: urlFor(database) });
  await client.connect();
  return client;
}

async function migrateAndSeed(database: string, seed: boolean): Promise<void> {
  expect(run("npx prisma migrate deploy", database).status).toBe(0);
  if (seed) expect(run("npx ts-node prisma/seed.ts", database).status).toBe(0);
}

/** Row count and a checksum over every row (columns as text, ordered by PK). */
async function tableFingerprint(client: Client, table: string): Promise<{ rows: number; checksum: string }> {
  const columns = (
    await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      [table]
    )
  ).rows.map((row) => row.column_name);
  const keys = await primaryKeyColumns(client, table);
  const select = columns.map((column) => `${quoteIdentifier(column)}::text AS ${quoteIdentifier(column)}`).join(", ");
  const order = keys.length > 0 ? ` ORDER BY ${keys.map(quoteIdentifier).join(", ")}` : "";
  const result = await client.query<{ content: string }>(
    `SELECT COALESCE(string_agg(r::text, E'\n'), '') AS content FROM (SELECT ${select} FROM ${quoteIdentifier(table)}${order}) r`
  );
  const count = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(table)}`);
  return {
    rows: Number(count.rows[0].count),
    checksum: createHash("sha256").update(result.rows[0].content).digest("hex"),
  };
}

async function expectSameContents(source: Client, target: Client, tables: string[]): Promise<void> {
  for (const table of tables) {
    const before = await tableFingerprint(source, table);
    const after = await tableFingerprint(target, table);
    expect({ table, ...after }).toEqual({ table, ...before });
  }
}

async function expectAllEmpty(client: Client, tables: string[]): Promise<void> {
  for (const table of tables) {
    expect((await tableFingerprint(client, table)).rows).toBe(0);
  }
}

/** Rewrites a copy of the backup with a new manifest value and a recomputed checksum. */
async function copyWithEdits(file: string, target: string, edit: (lines: string[], manifest: Record<string, unknown>) => string[]): Promise<void> {
  const all = (await fs.readFile(file, "utf8")).split("\n").filter((line) => line !== "");
  const header = all[0];
  const lines = all.slice(1);
  const manifest = JSON.parse(lines[lines.length - 1]) as Record<string, unknown>;
  const data = edit(lines.slice(0, -1), manifest);
  manifest.dataChecksum = createHash("sha256").update(data.map((line) => `${line}\n`).join("")).digest("hex");
  await fs.writeFile(target, [header, ...data, JSON.stringify(manifest)].join("\n") + "\n");
}

describe("Backup and restore (e2e)", () => {
  let admin: Client;
  let source: Client;
  let target: Client;
  let atomic: Client;
  let tables: string[] = [];
  let backupFile = "";
  let encryptedFile = "";
  let backupBytes = 0;
  let backupMs = 0;

  beforeAll(async () => {
    admin = await connect("postgres");
    for (const name of [SRC, DST, ATOMIC]) await createDatabase(admin, name);
    await migrateAndSeed(SRC, true);
    await migrateAndSeed(DST, false);
    await migrateAndSeed(ATOMIC, false);
    // The data migration inserts permission rows even on an unseeded database.
    for (const database of [DST, ATOMIC]) {
      const client = await connect(database);
      await client.query(`DELETE FROM "Permission"`);
      await client.end();
    }

    source = await connect(SRC);
    target = await connect(DST);
    atomic = await connect(ATOMIC);
    tables = (
      await source.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations' ORDER BY table_name`
      )
    ).rows.map((row) => row.table_name);

    await fs.mkdir(OUT_DIR, { recursive: true });
    const started = Date.now();
    const backup = run(`npx ts-node scripts/backup-db.ts --confirm --out "${OUT_DIR}"`, SRC);
    backupMs = Date.now() - started;
    if (backup.status !== 0) throw new Error(backup.output);
    const name = /Backup written: (\S+)/.exec(backup.output)![1];
    backupFile = path.join(OUT_DIR, name);
    backupBytes = (await fs.stat(backupFile)).size;
  });

  afterAll(async () => {
    await source?.end();
    await target?.end();
    await atomic?.end();
    for (const name of [SRC, DST, ATOMIC]) await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)} WITH (FORCE)`);
    await admin.end();
    await fs.rm(OUT_DIR, { recursive: true, force: true });
  });

  it("restores every table exactly (counts and content checksums)", async () => {
    expect(run(`npx ts-node scripts/backup-db.ts --verify "${backupFile}"`, SRC).status).toBe(0);
    const restore = run(`npx ts-node scripts/restore-db.ts --confirm --file "${backupFile}"`, DST);
    expect(restore.output).toContain("Restore complete");
    await expectSameContents(source, target, tables);
    expect(backupBytes).toBeGreaterThan(0);
    expect(backupMs).toBeGreaterThan(0);
  });

  it("refuses a non-empty target without --wipe", async () => {
    const result = run(`npx ts-node scripts/restore-db.ts --confirm --file "${backupFile}"`, DST);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Refusing to restore");
  });

  it("refuses a wipe when the typed database name does not match", async () => {
    const result = run(
      `npx ts-node scripts/restore-db.ts --confirm --file "${backupFile}" --wipe --confirm-database-name wrong_name`,
      DST
    );
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Database name confirmation did not match");
    await expectSameContents(source, target, tables.slice(0, 3));
  });

  it("rejects a tampered backup file and writes nothing", async () => {
    const tampered = path.join(OUT_DIR, "tampered.ndjson");
    const raw = await fs.readFile(backupFile, "utf8");
    // Flip one byte inside a value without recomputing the checksum.
    await fs.writeFile(tampered, raw.replace(/"row":\["/, '"row":["X'));
    const beforeRows = await tableFingerprint(target, tables[0]);
    expect(run(`npx ts-node scripts/backup-db.ts --verify "${tampered}"`, DST).status).not.toBe(0);
    expect(run(`npx ts-node scripts/restore-db.ts --confirm --file "${tampered}" --wipe --confirm-database-name ${DST}`, DST).status).not.toBe(0);
    expect(await tableFingerprint(target, tables[0])).toEqual(beforeRows);
  });

  it("refuses a backup from a different migration level", async () => {
    const mismatched = path.join(OUT_DIR, "mismatched.ndjson");
    await copyWithEdits(backupFile, mismatched, (data, manifest) => {
      manifest.migration = "99999999999999_not_a_real_migration";
      return data;
    });
    const result = run(`npx ts-node scripts/restore-db.ts --confirm --file "${mismatched}" --wipe --confirm-database-name ${DST}`, DST);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Migration mismatch");
    await expectSameContents(source, target, tables.slice(0, 3));
  });

  it("round-trips an encrypted backup and rejects a wrong passphrase", async () => {
    const backup = run(`npx ts-node scripts/backup-db.ts --confirm --encrypt --out "${OUT_DIR}"`, SRC, { BACKUP_PASSPHRASE: PASSPHRASE });
    expect(backup.status).toBe(0);
    const name = /Backup written: (\S+)/.exec(backup.output)![1];
    encryptedFile = path.join(OUT_DIR, name);
    expect(encryptedFile.endsWith(".enc")).toBe(true);

    expect(run(`npx ts-node scripts/backup-db.ts --verify "${encryptedFile}"`, DST, { BACKUP_PASSPHRASE: PASSPHRASE }).status).toBe(0);
    expect(run(`npx ts-node scripts/backup-db.ts --verify "${encryptedFile}"`, DST, { BACKUP_PASSPHRASE: `${PASSPHRASE}-wrong` }).status).not.toBe(0);

    const beforeRows = await tableFingerprint(target, tables[0]);
    expect(
      run(`npx ts-node scripts/restore-db.ts --confirm --file "${encryptedFile}" --wipe --confirm-database-name ${DST}`, DST, {
        BACKUP_PASSPHRASE: `${PASSPHRASE}-wrong`,
      }).status
    ).not.toBe(0);
    expect(await tableFingerprint(target, tables[0])).toEqual(beforeRows);

    const restore = run(`npx ts-node scripts/restore-db.ts --confirm --file "${encryptedFile}" --wipe --confirm-database-name ${DST}`, DST, {
      BACKUP_PASSPHRASE: PASSPHRASE,
    });
    expect(restore.output).toContain("Restore complete");
    await expectSameContents(source, target, tables);
  });

  it("rolls back atomically when a row fails midway", async () => {
    const broken = path.join(OUT_DIR, "broken.ndjson");
    await copyWithEdits(backupFile, broken, (data) => {
      const marker = data.findIndex((line) => line.includes('"table":"User"'));
      expect(marker).toBeGreaterThanOrEqual(0);
      const columns = JSON.parse(data[marker]).columns as string[];
      const index = columns.indexOf("failedLoginCount");
      expect(index).toBeGreaterThanOrEqual(0);
      const rowIndex = data.findIndex((line, i) => i > marker && line.includes('"row":['));
      const parsed = JSON.parse(data[rowIndex]) as { row: (string | null)[] };
      parsed.row[index] = "not-a-number";
      data[rowIndex] = JSON.stringify(parsed);
      return data;
    });

    const result = run(`npx ts-node scripts/restore-db.ts --confirm --file "${broken}"`, ATOMIC);
    expect(result.status).not.toBe(0);
    await expectAllEmpty(atomic, tables);
  });
});
