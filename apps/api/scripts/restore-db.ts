/**
 * Restores a backup produced by scripts/backup-db.ts.
 *
 * Usage (from apps/api):
 *   $env:DATABASE_URL = "<connection string>"
 *   npx ts-node scripts/restore-db.ts --confirm --file <backup>
 *   npx ts-node scripts/restore-db.ts --confirm --file <backup> --wipe --confirm-database-name <name>
 *
 * Safety: verifies the manifest checksum first, refuses a target that already
 * has rows unless --wipe is given (then it prints only host and database name
 * and requires the database name to be typed), requires the same latest Prisma
 * migration as the backup, and loads everything in ONE transaction with a final
 * row-count check, so any failure leaves the target untouched.
 * Never prints the connection string or row data.
 */
import readline from "node:readline/promises";
import {
  backupLines,
  connect,
  databaseName,
  describeTarget,
  foreignKeyOrder,
  latestMigration,
  quoteIdentifier,
  readHeader,
  verifyBackup,
} from "./backup-lib";
import { resolveDatabaseUrl, resolvePassphrase } from "./credentials";
import type { Client } from "pg";

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function countRows(client: Client, table: string): Promise<number> {
  const result = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM ${quoteIdentifier(table)}`);
  return Number(result.rows[0].count);
}

/** Resets every sequence owned by a column of the restored tables. */
async function resetSequences(client: Client, tables: string[]): Promise<void> {
  const owned = await client.query<{ sequence: string; table_name: string; column: string }>(
    `SELECT s.relname AS sequence, t.relname AS table_name, a.attname AS column
     FROM pg_class s
     JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
     JOIN pg_class t ON t.oid = d.refobjid
     JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid
     WHERE s.relkind = 'S' AND t.relnamespace = 'public'::regnamespace AND t.relname = ANY($1)`,
    [tables]
  );
  for (const row of owned.rows) {
    await client.query(
      `SELECT setval($1::regclass, COALESCE((SELECT MAX(${quoteIdentifier(row.column)}) FROM ${quoteIdentifier(row.table_name)}), 0) + 1, false)`,
      [`public.${quoteIdentifier(row.sequence)}`]
    );
  }
}

async function restore(): Promise<void> {
  const file = argument("--file");
  if (!file) throw new Error("--file <backup> is required");
  if (!process.argv.includes("--confirm")) throw new Error("Refusing to run without --confirm");

  // Verification happens before any database connection.
  const { header } = await readHeader(file);
  const passphrase = header.encrypted ? await resolvePassphrase() : undefined;
  const { manifest } = await verifyBackup(file, passphrase);

  const url = await resolveDatabaseUrl();
  const client = await connect(url);
  try {
    const current = await latestMigration(client);
    if ((current ?? null) !== (manifest.migration ?? null)) {
      throw new Error(
        `Migration mismatch: the database is at ${current ?? "none"}, the backup is at ${manifest.migration ?? "none"}. Aborting.`
      );
    }

    const names = manifest.tables.map((table) => table.name);
    const nonEmpty: string[] = [];
    for (const table of names) {
      if ((await countRows(client, table)) > 0) nonEmpty.push(table);
    }

    const wipe = process.argv.includes("--wipe");
    if (nonEmpty.length > 0 && !wipe) {
      throw new Error(
        `Refusing to restore: the target already has rows in ${nonEmpty.length} table(s) (${nonEmpty.slice(0, 5).join(", ")}${nonEmpty.length > 5 ? ", ..." : ""}). Pass --wipe to replace them.`
      );
    }
    if (wipe && nonEmpty.length > 0) {
      const expected = databaseName(url);
      console.log(`About to wipe ${describeTarget(url)}.`);
      const supplied = argument("--confirm-database-name") ?? (await ask(`Type the database name (${expected}) to continue: `));
      if (supplied !== expected) throw new Error("Database name confirmation did not match; nothing was changed");
    }

    const order = await foreignKeyOrder(client, names);
    const rank = new Map(order.map((table, index) => [table, index]));

    await client.query("BEGIN");
    try {
      if (wipe) {
        await client.query(`TRUNCATE TABLE ${names.map(quoteIdentifier).join(", ")} RESTART IDENTITY CASCADE`);
      }

      const inserted = new Map<string, number>(names.map((table) => [table, 0]));
      let currentTable: { name: string; columns: string[] } | undefined;
      let pending: { table: string; columns: string[]; values: (string | null)[] } | undefined;

      const insert = async () => {
        if (!pending) return;
        const placeholders = pending.columns.map((_, index) => `$${index + 1}`).join(", ");
        await client.query(
          `INSERT INTO ${quoteIdentifier(pending.table)} (${pending.columns.map(quoteIdentifier).join(", ")}) VALUES (${placeholders})`,
          pending.values
        );
        inserted.set(pending.table, (inserted.get(pending.table) ?? 0) + 1);
        pending = undefined;
      };

      for await (const line of backupLines(file, passphrase)) {
        const parsed = JSON.parse(line) as { type?: string; table?: string; columns?: string[]; row?: (string | null)[] };
        if (parsed.type === "manifest") continue;
        if (parsed.table !== undefined) {
          await insert();
          if (rank.get(parsed.table)! < rank.get(currentTable?.name ?? parsed.table)!) {
            throw new Error(`Backup table order is not safe for foreign keys at ${parsed.table}`);
          }
          currentTable = { name: parsed.table, columns: parsed.columns ?? [] };
        } else if (parsed.row !== undefined) {
          if (!currentTable) throw new Error("Row before any table");
          pending = { table: currentTable.name, columns: currentTable.columns, values: parsed.row };
          await insert();
        }
      }

      for (const table of manifest.tables) {
        const rows = await countRows(client, table.name);
        if (rows !== table.rows) {
          throw new Error(`Row count mismatch in ${table.name}: expected ${table.rows}, found ${rows}`);
        }
      }
      await resetSequences(client, names);
      await client.query("COMMIT");
      console.log(`Restore complete: ${manifest.tables.length} tables, ${manifest.totalRows} rows verified.`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    await client.end();
  }
}

async function ask(question: string): Promise<string> {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(question);
  } finally {
    prompt.close();
  }
}

restore().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Restore failed");
  process.exitCode = 1;
});
