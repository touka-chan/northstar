/**
 * Credential entry helpers: URL building round-trips, session-port refusal,
 * non-interactive fallback, no secret in any message, and the hidden prompt.
 */
import readline from "node:readline";
import { PassThrough } from "node:stream";
import { Client } from "pg";
import { assertSessionPort, buildDatabaseUrl, promptHidden, resolveDatabaseUrl, type PromptInput } from "../scripts/credentials";

class FakeTty extends PassThrough implements PromptInput {
  isTTY = true;
  rawModes: boolean[] = [];
  setRawMode(mode: boolean): this {
    this.rawModes.push(mode);
    return this;
  }
}

function collect(output: PassThrough): () => string {
  let written = "";
  output.on("data", (chunk: Buffer) => (written += chunk.toString()));
  return () => written;
}

const RESERVED_PASSWORD = `p@ss:w/rd?with#all[reserved]%chars spaces "double" 'single' \\backslash ünïcode €`;
const RESERVED_USER = `us er@:/?[]%#`;
const FAKE_PASSWORD = "S3cr3t-Unique-Pass-!!!";

describe("Credentials (e2e)", () => {
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it("percent-encodes user, password and database so they round-trip", () => {
    const url = buildDatabaseUrl({
      host: "db.example.com",
      port: 5432,
      database: "northstar db",
      user: RESERVED_USER,
      password: RESERVED_PASSWORD,
    });

    const parsed = new URL(url);
    expect(decodeURIComponent(parsed.username)).toBe(RESERVED_USER);
    expect(decodeURIComponent(parsed.password)).toBe(RESERVED_PASSWORD);
    expect(parsed.hostname).toBe("db.example.com");
    expect(parsed.port).toBe("5432");
    expect(decodeURIComponent(parsed.pathname.slice(1))).toBe("northstar db");

    // The real pg driver parsing must recover the exact values.
    const client = new Client({ connectionString: url });
    expect(client.user).toBe(RESERVED_USER);
    expect(client.password).toBe(RESERVED_PASSWORD);
    expect(client.host).toBe("db.example.com");
    expect(client.port).toBe(5432);
    expect(client.database).toBe("northstar db");
  });

  it("refuses the transaction pooler on port 6543", async () => {
    expect(() => assertSessionPort("postgresql://u:p@host:6543/db")).toThrow(/6543.*5432/);
    process.env.DATABASE_URL = "postgresql://u:p@host:6543/db";
    await expect(resolveDatabaseUrl()).rejects.toThrow(/session pooler on port 5432/);
  });

  it("fails clearly without DATABASE_URL and without an interactive terminal", async () => {
    delete process.env.DATABASE_URL;
    const input = new PassThrough() as PromptInput;
    input.isTTY = false;
    await expect(resolveDatabaseUrl({ input, output: new PassThrough() })).rejects.toThrow(
      /DATABASE_URL is not set and there is no interactive terminal/
    );
  });

  it("uses DATABASE_URL unchanged and prompts for nothing when it is set", async () => {
    const url = "postgresql://user:pass@localhost:5434/northstar_test?schema=public";
    process.env.DATABASE_URL = url;
    const input = new FakeTty();
    const output = new PassThrough();
    const written = collect(output);
    expect(await resolveDatabaseUrl({ input, output })).toBe(url);
    expect(written()).toBe("");
    expect(input.rawModes).toEqual([]);
  });

  it("never puts the password in an error message", async () => {
    // Deliberately failing connection to a closed port.
    const client = new Client({
      connectionString: buildDatabaseUrl({ host: "127.0.0.1", port: 1, database: "nope", user: "u", password: FAKE_PASSWORD }),
      connectionTimeoutMillis: 2000,
    });
    let message = "";
    try {
      await client.connect();
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    } finally {
      await client.end().catch(() => undefined);
    }
    expect(message.length).toBeGreaterThan(0);
    expect(message).not.toContain(FAKE_PASSWORD);

    // Deliberately failing URL refusal.
    process.env.DATABASE_URL = `postgresql://u:${encodeURIComponent(FAKE_PASSWORD)}@host:6543/db`;
    let refusal = "";
    try {
      await resolveDatabaseUrl();
    } catch (error) {
      refusal = error instanceof Error ? error.message : String(error);
    }
    expect(refusal).toMatch(/6543/);
    expect(refusal).not.toContain(FAKE_PASSWORD);
    expect(refusal).not.toContain("postgresql://");
  });

  const hiddenSetup = () => {
    const input = new FakeTty();
    const output = new PassThrough();
    const written = collect(output);
    return { input, output, written };
  };

  it("never echoes typed characters (only the label and a newline)", async () => {
    const { input, output, written } = hiddenSetup();
    const answer = promptHidden("Passphrase: ", { input, output });
    input.write("hunter2-secret\n");
    expect(await answer).toBe("hunter2-secret");
    expect(written()).toBe("Passphrase: \n");
    expect(input.rawModes[0]).toBe(true);
    expect(input.rawModes[input.rawModes.length - 1]).toBe(false);
  });

  it("handles backspace for a multi-byte character and a surrogate pair", async () => {
    const { input, output } = hiddenSetup();
    const answer = promptHidden("x: ", { input, output });
    input.write("aé😀x");
    input.write("\x7f"); // x
    input.write("\x7f"); // the surrogate pair
    input.write("\x7f"); // é
    input.write("\n");
    expect(await answer).toBe("a");
  });

  it("accepts a pasted chunk with a trailing Enter and Enter split across chunks", async () => {
    const first = hiddenSetup();
    const pasted = promptHidden("x: ", { input: first.input, output: first.output });
    first.input.write("pasted-secret\n");
    expect(await pasted).toBe("pasted-secret");

    const second = hiddenSetup();
    const split = promptHidden("x: ", { input: second.input, output: second.output });
    second.input.write("split");
    second.input.write("\r");
    second.input.write("\n");
    expect(await split).toBe("split");
  });

  it("ignores ANSI escape sequences", async () => {
    const { input, output } = hiddenSetup();
    const answer = promptHidden("x: ", { input, output });
    input.write("a\x1b[Ab\x1b[3~\x1bOPc\n");
    expect(await answer).toBe("abc");
  });

  it("rejects Ctrl+C and Ctrl+D (empty) and restores raw mode", async () => {
    const cancel = hiddenSetup();
    const cancelled = promptHidden("x: ", { input: cancel.input, output: cancel.output });
    cancel.input.write("\x03");
    await expect(cancelled).rejects.toThrow("Cancelled");
    expect(cancel.input.rawModes[cancel.input.rawModes.length - 1]).toBe(false);

    const eof = hiddenSetup();
    const closed = promptHidden("x: ", { input: eof.input, output: eof.output });
    eof.input.write("\x04");
    await expect(closed).rejects.toThrow("Input closed");
    expect(eof.input.rawModes[eof.input.rawModes.length - 1]).toBe(false);

    const gone = hiddenSetup();
    const pending = promptHidden("x: ", { input: gone.input, output: gone.output });
    gone.input.destroy();
    await expect(pending).rejects.toThrow("Input closed");
    expect(gone.input.rawModes[gone.input.rawModes.length - 1]).toBe(false);
  });

  it("lets a visible prompt, a hidden prompt and a visible prompt share the streams", async () => {
    const input = new FakeTty();
    const output = new PassThrough();
    const written = collect(output);

    const rl1 = readline.createInterface({ input, output });
    const hostAnswer = new Promise<string>((resolve) => rl1.question("Host: ", resolve));
    input.write("db.example.com\n");
    expect((await hostAnswer).trim()).toBe("db.example.com");
    rl1.close();

    const hidden = promptHidden("Password: ", { input, output });
    input.write("s3cret-value\n");
    expect(await hidden).toBe("s3cret-value");

    const rl2 = readline.createInterface({ input, output });
    const userAnswer = new Promise<string>((resolve) => rl2.question("User: ", resolve));
    input.write("northstar\n");
    expect((await userAnswer).trim()).toBe("northstar");
    rl2.close();

    expect(written()).not.toContain("s3cret-value");
  });
});
