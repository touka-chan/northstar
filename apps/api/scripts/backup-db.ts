/**
 * Consistent on-demand backup of the whole public schema.
 *
 * Usage (from apps/api):
 *   $env:DATABASE_URL = "<connection string>"
 *   npx ts-node scripts/backup-db.ts --confirm [--encrypt] [--out <dir>]
 *   npx ts-node scripts/backup-db.ts --verify <file>
 *
 * The dump runs in one READ ONLY REPEATABLE READ transaction, lists tables
 * from the catalog (so new tables are never forgotten) and streams each table
 * to disk. --encrypt needs BACKUP_PASSPHRASE (AES-256-GCM, scrypt key).
 * --verify checks a file's checksum and manifest with no database connection.
 * Never prints the connection string or row data.
 */
import path from "node:path";
import { promises as fs } from "node:fs";
import {
  connect,
  createBackupWriter,
  defaultBackupDir,
  exportTables,
  columnsByTable,
  foreignKeyOrder,
  latestMigration,
  primaryKeyColumns,
  quoteIdentifier,
  readHeader,
  streamRows,
  verifyBackup,
  type BackupManifest,
  type ManifestTable,
} from "./backup-lib";
import { resolveDatabaseUrl, resolvePassphrase } from "./credentials";

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function verify(file: string): Promise<void> {
  const { header } = await readHeader(file);
  const passphrase = header.encrypted ? await resolvePassphrase() : undefined;
  const { manifest } = await verifyBackup(file, passphrase);
  console.log(
    `OK ${path.basename(file)}: checksum valid, ${manifest.tables.length} tables, ${manifest.totalRows} rows, ` +
      `migration ${manifest.migration ?? "none"}, created ${manifest.createdAt}, ${header.encrypted ? "encrypted" : "plain"}`
  );
}

async function backup(): Promise<void> {
  if (!process.argv.includes("--confirm")) {
    throw new Error("Refusing to run without --confirm");
  }
  const encrypt = process.argv.includes("--encrypt");
  const passphrase = encrypt ? await resolvePassphrase({ confirm: true }) : undefined;

  const outDir = argument("--out") ?? defaultBackupDir();
  await fs.mkdir(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const finalPath = path.join(outDir, `northstar-${stamp}.ndjson${encrypt ? ".enc" : ""}`);
  if (await fs.stat(finalPath).then(() => true, () => false)) {
    throw new Error(`Backup already exists: ${path.basename(finalPath)}`);
  }

  const client = await connect(await resolveDatabaseUrl());
  let manifest: BackupManifest;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const tables = await foreignKeyOrder(client, await exportTables(client));
    const columns = await columnsByTable(client, tables);
    const migration = await latestMigration(client);
    const writer = await createBackupWriter(finalPath, encrypt, passphrase);

    const exported: ManifestTable[] = [];
    for (const table of tables) {
      const cols = columns.get(table) ?? [];
      writer.writeDataLine(JSON.stringify({ table, columns: cols }));
      let rows = 0;
      const select = cols.map((column) => `${quoteIdentifier(column)}::text`).join(", ");
      const keys = await primaryKeyColumns(client, table);
      const order = keys.length > 0 ? ` ORDER BY ${keys.map(quoteIdentifier).join(", ")}` : "";
      await streamRows(client, `SELECT ${select} FROM ${quoteIdentifier(table)}${order}`, (row) => {
        writer.writeDataLine(JSON.stringify({ row: cols.map((column) => (row[column] === null ? null : String(row[column]))) }));
        rows += 1;
      });
      exported.push({ name: table, rows, columns: cols });
    }
    await client.query("COMMIT");

    manifest = {
      type: "manifest",
      createdAt: new Date().toISOString(),
      migration,
      tables: exported,
      totalRows: exported.reduce((sum, table) => sum + table.rows, 0),
      dataChecksum: writer.dataChecksum,
    };
    await writer.finish(manifest);
  } finally {
    await client.end();
  }

  const size = (await fs.stat(finalPath)).size;
  console.log(
    `Backup written: ${path.basename(finalPath)} (${manifest.tables.length} tables, ${manifest.totalRows} rows, ` +
      `${(size / 1024).toFixed(1)} KiB, migration ${manifest.migration ?? "none"}, ${encrypt ? "encrypted" : "plain"})`
  );
}

async function main(): Promise<void> {
  const file = argument("--verify");
  if (file) return verify(file);
  return backup();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Backup failed");
  process.exitCode = 1;
});
