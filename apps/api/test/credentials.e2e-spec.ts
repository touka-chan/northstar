/**
 * Credential entry helpers: URL building round-trips, session-port refusal,
 * non-interactive fallback, no secret in any message, and the hidden prompt.
 */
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

  it("does not echo typed characters and restores the terminal state", async () => {
    const input = new FakeTty();
    const output = new PassThrough();
    const written = collect(output);
    const answer = promptHidden("Passphrase: ", { input, output });
    input.write("hunter2-secret\n");
    expect(await answer).toBe("hunter2-secret");
    expect(written()).toContain("Passphrase: ");
    expect(written()).not.toContain("hunter2");
    expect(input.rawModes[0]).toBe(true);
    expect(input.rawModes[input.rawModes.length - 1]).toBe(false);

    const failing = new FakeTty();
    const pending = promptHidden("Again: ", { input: failing, output: new PassThrough() });
    failing.destroy();
    await expect(pending).rejects.toThrow("Input closed");
    expect(failing.rawModes[0]).toBe(true);
    expect(failing.rawModes[failing.rawModes.length - 1]).toBe(false);
  });
});
