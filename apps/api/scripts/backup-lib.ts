/**
 * Shared plumbing for the backup, restore and verify scripts.
 *
 * Values are exported as PostgreSQL's own text representation of every column
 * (`column::text`), which round-trips timestamps, decimals, JSON, enums,
 * booleans, arrays, bytea and nulls exactly: on restore the same text is bound
 * and PostgreSQL parses it back into the column type.
 *
 * The backup file is newline-delimited JSON:
 *   {"format":"northstar-backup","version":1,"encrypted":false}
 *   {"table":"User","columns":["id","email"]}
 *   {"row":["clx...","a@b.c"]}
 *   ...
 *   {"type":"manifest","tables":[{"name":"User","rows":1,...}],...,"dataChecksum":"..."}
 * The checksum covers every data line (table markers and rows), not the manifest.
 * Encrypted files keep the same header (with salt and iv), followed by the raw
 * AES-256-GCM ciphertext with the 16-byte auth tag at the end.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { createReadStream, createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import type { Readable } from "node:stream";
import { Client, Query } from "pg";

export const BACKUP_FORMAT = "northstar-backup";
export const BACKUP_VERSION = 1;
export const MIGRATIONS_TABLE = "_prisma_migrations";
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

export interface BackupHeader {
  format: string;
  version: number;
  encrypted: boolean;
  cipher?: string;
  kdf?: string;
  salt?: string;
  iv?: string;
}

export interface ManifestTable {
  name: string;
  rows: number;
  columns: string[];
}

export interface BackupManifest {
  type: "manifest";
  createdAt: string;
  migration: string | null;
  tables: ManifestTable[];
  totalRows: number;
  dataChecksum: string;
}

export interface VerifiedBackup {
  header: BackupHeader;
  manifest: BackupManifest;
}

/* Environment and URLs ------------------------------------------------- */

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** Host and database name only: never credentials. */
export function describeTarget(url: string): string {
  const parsed = new URL(url);
  return `host ${parsed.hostname}, database ${databaseName(url)}`;
}

export function databaseName(url: string): string {
  return new URL(url).pathname.replace(/^\//, "");
}

export function passphraseFromEnv(): string {
  const value = process.env.BACKUP_PASSPHRASE;
  if (!value) throw new Error("BACKUP_PASSPHRASE is required for encrypted backups");
  return value;
}

/* File writing --------------------------------------------------------- */

function headerLine(header: BackupHeader): string {
  return `${JSON.stringify(header)}\n`;
}

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, 32, SCRYPT);
}

export interface BackupWriter {
  readonly dataChecksum: string;
  writeDataLine(line: string): void;
  finish(manifest: BackupManifest): Promise<string>;
}

/**
 * Streams data lines to a temporary plaintext file while hashing them, then
 * (optionally) encrypts into the final file. Never holds the backup in memory.
 */
export async function createBackupWriter(
  finalPath: string,
  encrypt: boolean,
  passphrase?: string
): Promise<BackupWriter> {
  const tempPath = `${finalPath}.tmp`;
  const hash = createHash("sha256");
  const stream = createWriteStream(tempPath);
  const written = new Promise<void>((resolve, reject) => {
    stream.on("finish", resolve);
    stream.on("error", reject);
  });
  return {
    get dataChecksum() {
      return hash.digest("hex");
    },
    writeDataLine(line: string) {
      stream.write(`${line}\n`);
      hash.update(`${line}\n`);
    },
    async finish(manifest: BackupManifest) {
      stream.write(`${JSON.stringify(manifest)}\n`);
      stream.end();
      await written;

      if (!encrypt) {
        await fs.writeFile(finalPath, headerLine({ format: BACKUP_FORMAT, version: BACKUP_VERSION, encrypted: false }));
        await new Promise<void>((resolve, reject) =>
          createReadStream(tempPath).pipe(createWriteStream(finalPath, { flags: "a" })).on("finish", resolve).on("error", reject)
        );
        await fs.rm(tempPath);
        return finalPath;
      }

      const salt = randomBytes(16);
      const iv = randomBytes(12);
      await fs.writeFile(
        finalPath,
        headerLine({
          format: BACKUP_FORMAT,
          version: BACKUP_VERSION,
          encrypted: true,
          cipher: "aes-256-gcm",
          kdf: "scrypt",
          salt: salt.toString("base64"),
          iv: iv.toString("base64"),
        })
      );
      const cipher = createCipheriv("aes-256-gcm", deriveKey(passphrase!, salt), iv);
      const out = createWriteStream(finalPath, { flags: "a" });
      await new Promise<void>((resolve, reject) => {
        createReadStream(tempPath)
          .pipe(cipher)
          .on("error", reject)
          .pipe(out)
          .on("finish", resolve)
          .on("error", reject);
      });
      await fs.appendFile(finalPath, cipher.getAuthTag());
      await fs.rm(tempPath);
      return finalPath;
    },
  };
}

/* File reading --------------------------------------------------------- */

export async function readHeader(file: string): Promise<{ header: BackupHeader; offset: number }> {
  const handle = await fs.open(file, "r");
  try {
    const buffer = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const newline = buffer.subarray(0, bytesRead).indexOf(10);
    if (newline === -1) throw new Error("Invalid backup file: missing header");
    const header = JSON.parse(buffer.subarray(0, newline).toString("utf8")) as BackupHeader;
    if (header.format !== BACKUP_FORMAT || header.version !== BACKUP_VERSION) {
      throw new Error("Unsupported backup file");
    }
    return { header, offset: newline + 1 };
  } finally {
    await handle.close();
  }
}

/** Streams the plaintext lines of a backup, decrypting when needed. */
export async function* backupLines(file: string, passphrase?: string): AsyncGenerator<string> {
  const { header, offset } = await readHeader(file);
  let input: Readable = createReadStream(file, { start: offset });
  if (header.encrypted) {
    const pass = passphrase ?? passphraseFromEnv();
    const size = (await fs.stat(file)).size;
    const tag = Buffer.alloc(16);
    const handle = await fs.open(file, "r");
    try {
      await handle.read(tag, 0, 16, size - 16);
    } finally {
      await handle.close();
    }
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(pass, Buffer.from(header.salt!, "base64")), Buffer.from(header.iv!, "base64"));
    decipher.setAuthTag(tag);
    input = createReadStream(file, { start: offset, end: size - 17 }).pipe(decipher);
  }
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line !== "") yield line;
  }
}

/** Verifies the checksum, the table list and the row counts without any DB. */
export async function verifyBackup(file: string, passphrase?: string): Promise<VerifiedBackup> {
  const { header } = await readHeader(file);
  const hash = createHash("sha256");
  const seen: { name: string; columns: string[]; rows: number }[] = [];
  let manifest: BackupManifest | undefined;
  let current: { name: string; columns: string[]; rows: number } | undefined;

  for await (const line of backupLines(file, passphrase)) {
    const parsed = JSON.parse(line) as { type?: string; table?: string; columns?: string[]; row?: unknown[] };
    if (parsed.type === "manifest") {
      manifest = parsed as unknown as BackupManifest;
      continue;
    }
    if (manifest) throw new Error("Invalid backup: data after the manifest");
    hash.update(`${line}\n`);
    if (parsed.table !== undefined) {
      current = { name: parsed.table, columns: parsed.columns ?? [], rows: 0 };
      seen.push(current);
    } else if (parsed.row !== undefined) {
      if (!current) throw new Error("Invalid backup: row before any table");
      if (parsed.row.length !== current.columns.length) throw new Error("Invalid backup: row width mismatch");
      current.rows += 1;
    } else {
      throw new Error("Invalid backup: unknown line");
    }
  }

  if (!manifest) throw new Error("Invalid backup: missing manifest");
  if (hash.digest("hex") !== manifest.dataChecksum) throw new Error("Backup checksum mismatch");
  if (seen.length !== manifest.tables.length) throw new Error("Backup manifest does not match its tables");
  seen.forEach((table, index) => {
    const expected = manifest!.tables[index];
    if (table.name !== expected.name || table.rows !== expected.rows) {
      throw new Error(`Backup manifest does not match table ${table.name}`);
    }
  });
  if (manifest.totalRows !== seen.reduce((sum, table) => sum + table.rows, 0)) {
    throw new Error("Backup manifest total does not match its tables");
  }
  return { header, manifest };
}

/* Database helpers ----------------------------------------------------- */

export async function connect(url = databaseUrl()): Promise<Client> {
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

/** Every public base table except Prisma's migration bookkeeping. */
export async function exportTables(client: Client): Promise<string[]> {
  const result = await client.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> $1
     ORDER BY table_name`,
    [MIGRATIONS_TABLE]
  );
  return result.rows.map((row) => row.table_name);
}

export async function columnsByTable(client: Client, tables: string[]): Promise<Map<string, string[]>> {
  const result = await client.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY($1)
     ORDER BY table_name, ordinal_position`,
    [tables]
  );
  const map = new Map<string, string[]>();
  for (const row of result.rows) {
    map.set(row.table_name, [...(map.get(row.table_name) ?? []), row.column_name]);
  }
  return map;
}

export async function latestMigration(client: Client): Promise<string | null> {
  const exists = await client.query<{ exists: boolean }>(
    `SELECT to_regclass($1) IS NOT NULL AS exists`,
    [`public.${MIGRATIONS_TABLE}`]
  );
  if (!exists.rows[0]?.exists) return null;
  const result = await client.query<{ migration_name: string }>(
    `SELECT migration_name FROM "${MIGRATIONS_TABLE}" WHERE finished_at IS NOT NULL
     ORDER BY finished_at DESC, started_at DESC LIMIT 1`
  );
  return result.rows[0]?.migration_name ?? null;
}

/** Primary key columns in key order, for a deterministic export. */
export async function primaryKeyColumns(client: Client, table: string): Promise<string[]> {
  const result = await client.query<{ attname: string }>(
    `SELECT a.attname FROM pg_index i
     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
     WHERE i.indrelid = $1::regclass AND i.indisprimary
     ORDER BY array_position(i.indkey, a.attnum)`,
    [`"${table}"`]
  );
  return result.rows.map((row) => row.attname);
}

/** Tables ordered so that a referenced table always comes before its referrer. */
export async function foreignKeyOrder(client: Client, tables: string[]): Promise<string[]> {
  const edges = await client.query<{ child: string; parent: string }>(
    `SELECT child.relname AS child, parent.relname AS parent
     FROM pg_constraint c
     JOIN pg_class child ON child.oid = c.conrelid
     JOIN pg_constraint p ON p.conindid = c.conindid AND p.contype = 'p'
     JOIN pg_class parent ON parent.oid = p.conrelid
     WHERE c.contype = 'f'
       AND child.relnamespace = 'public'::regnamespace
       AND parent.relnamespace = 'public'::regnamespace`
  );
  const known = new Set(tables);
  const parentsOf = new Map<string, Set<string>>(tables.map((table) => [table, new Set<string>()]));
  for (const edge of edges.rows) {
    if (known.has(edge.child) && known.has(edge.parent)) parentsOf.get(edge.child)?.add(edge.parent);
  }

  const ordered: string[] = [];
  const remaining = new Set(tables);
  while (remaining.size > 0) {
    const ready = [...remaining].filter((table) => [...(parentsOf.get(table) ?? [])].every((parent) => !remaining.has(parent) || parent === table));
    if (ready.length === 0) {
      // Cycle: append what is left in a stable order; the transaction still
      // fails closed if an FK is violated.
      ordered.push(...[...remaining].sort());
      break;
    }
    ready.sort();
    ordered.push(...ready);
    ready.forEach((table) => remaining.delete(table));
  }
  return ordered;
}

/** Streams the rows of one query without buffering them. */
export function streamRows(
  client: Client,
  sql: string,
  onRow: (row: Record<string, string | null>) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    // A Query instance with row listeners streams the rows instead of buffering them.
    const query = new Query(sql);
    query.on("row", (row: Record<string, string | null>) => onRow(row));
    query.on("end", () => resolve());
    query.on("error", reject);
    client.query(query);
  });
}

export function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function defaultBackupDir(): string {
  return path.join(__dirname, "..", ".backups");
}
