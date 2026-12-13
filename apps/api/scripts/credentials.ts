/**
 * Interactive credential entry for the production maintenance scripts.
 *
 * DATABASE_URL from the environment always wins (automation, CI, e2e tests).
 * Without it, an interactive terminal is prompted for the pieces and the URL is
 * built in memory with the user and password percent-encoded. The URL, the
 * password and the passphrase are never printed or written to disk.
 */
import readline from "node:readline";

export interface PromptInput extends NodeJS.ReadableStream {
  isTTY?: boolean;
  setRawMode?: (mode: boolean) => void;
}

export type PromptOutput = NodeJS.WritableStream;

export interface PromptIo {
  input: PromptInput;
  output: PromptOutput;
}

const DEFAULT_IO = (): PromptIo => ({ input: process.stdin, output: process.stdout });

/** Builds the connection URL. User and password are percent-encoded. */
export function buildDatabaseUrl(parts: {
  host: string;
  port: string | number;
  database: string;
  user: string;
  password: string;
}): string {
  const host = parts.host.trim();
  if (!host || /[@/?#\s]/.test(host)) throw new Error("Invalid database host");
  const port = Number(parts.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid database port");
  const user = encodeURIComponent(parts.user);
  const password = encodeURIComponent(parts.password);
  const database = encodeURIComponent(parts.database.trim() || "postgres");
  return `postgresql://${user}:${password}@${host}:${port}/${database}`;
}

/** Backups, restores, migrations and rotation need a session connection. */
export function assertSessionPort(url: string): void {
  const port = new URL(url).port || "5432";
  if (port === "6543") {
    throw new Error(
      "Port 6543 is the transaction pooler. Use the session pooler on port 5432 for backups, restores, migrations and password rotation."
    );
  }
}

/** A visible prompt (host, port, database, user). */
async function ask(question: string, io: PromptIo): Promise<string> {
  const rl = readline.createInterface({ input: io.input, output: io.output });
  try {
    return (await new Promise<string>((resolve) => rl.question(question, resolve))).trim();
  } finally {
    rl.close();
  }
}

/**
 * A hidden prompt: the typed characters are never written to the output.
 * The terminal's raw mode is restored on answer, cancellation or error.
 */
export async function promptHidden(label: string, io: PromptIo = DEFAULT_IO()): Promise<string> {
  const tty = Boolean(io.input.isTTY) && typeof io.input.setRawMode === "function";
  const rl = readline.createInterface({ input: io.input, output: io.output, terminal: tty });
  const mutable = rl as unknown as { _writeToOutput: (text: string) => void };
  mutable._writeToOutput = () => {};

  io.output.write(label);
  let cleanup = () => {};
  try {
    if (tty) io.input.setRawMode!(true);
    return await new Promise<string>((resolve, reject) => {
      let settled = false;
      const fail = (message: string) => {
        if (!settled) {
          settled = true;
          reject(new Error(message));
        }
      };
      rl.question("", (value) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      });
      rl.on("SIGINT", () => {
        fail("Cancelled");
        rl.close();
      });
      rl.on("close", () => fail("Input closed"));
      const onInputGone = () => fail("Input closed");
      io.input.on("close", onInputGone);
      io.input.on("error", onInputGone);
      cleanup = () => {
        io.input.removeListener("close", onInputGone);
        io.input.removeListener("error", onInputGone);
      };
    });
  } finally {
    cleanup();
    rl.close();
    if (tty) io.input.setRawMode!(false);
    io.output.write("\n");
  }
}

/**
 * The backup passphrase: BACKUP_PASSPHRASE when set, otherwise a hidden prompt.
 * When creating (encrypting) it asks twice and requires a match and 12 chars.
 */
export async function resolvePassphrase(options: { confirm?: boolean; io?: PromptIo } = {}): Promise<string> {
  const fromEnv = process.env.BACKUP_PASSPHRASE;
  if (fromEnv) return fromEnv;
  const io = options.io ?? DEFAULT_IO();
  const first = await promptHidden("Backup passphrase: ", io);
  if (!options.confirm) return first;
  if (first.length < 12) throw new Error("The backup passphrase must be at least 12 characters");
  const second = await promptHidden("Repeat the backup passphrase: ", io);
  if (first !== second) throw new Error("The backup passphrases do not match");
  return first;
}

/**
 * DATABASE_URL unchanged when set; otherwise prompts on an interactive
 * terminal. Always refuses the transaction pooler (port 6543).
 */
export async function resolveDatabaseUrl(io: PromptIo = DEFAULT_IO()): Promise<string> {
  const existing = process.env.DATABASE_URL;
  if (existing) {
    assertSessionPort(existing);
    return existing;
  }
  if (!io.input.isTTY) {
    throw new Error("DATABASE_URL is not set and there is no interactive terminal to prompt for it");
  }

  const host = await ask("Database host: ", io);
  if (!host) throw new Error("The database host is required");
  const port = (await ask("Database port (5432): ", io)) || "5432";
  const database = (await ask("Database name (postgres): ", io)) || "postgres";
  const user = await ask("Database user: ", io);
  if (!user) throw new Error("The database user is required");
  const password = await promptHidden("Database password: ", io);

  const url = buildDatabaseUrl({ host, port, database, user, password });
  assertSessionPort(url);
  return url;
}
