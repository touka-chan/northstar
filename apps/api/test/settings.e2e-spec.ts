const BASE = process.env.E2E_API_URL ?? "http://localhost:3101/api";

interface Json {
  [key: string]: unknown;
}

async function call(method: string, url: string, body?: unknown, token?: string): Promise<{ status: number; json: Json }> {
  const response = await fetch(BASE + url, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {
    json = {};
  }
  return { status: response.status, json };
}

async function login(email: string): Promise<string> {
  const result = await call("POST", "/auth/login", { email, password: "Northstar123!" });
  expect(result.status).toBe(201);
  return result.json.accessToken as string;
}

describe("Settings API (e2e)", () => {
  let admin: string;
  let auditor: string;

  beforeAll(async () => {
    admin = await login("paolo.lim@northstar.ph");
    auditor = await login("carla.domingo@northstar.ph");
  });

  afterAll(async () => {
    await call("PATCH", "/settings", { stock: { allowNegative: false, overReceiptTolerancePct: 0 } }, admin);
  });

  it("returns defaults for a company with no stored settings", async () => {
    const result = await call("GET", "/settings", undefined, admin);
    expect(result.status).toBe(200);
    const body = result.json as { company: Json; stock: Json };
    expect(body.stock).toEqual({ allowNegative: false, overReceiptTolerancePct: 0 });
    expect(body.company.baseCurrency).toBe("PHP");
    expect(body.company.timezone).toBe("Asia/Manila");
  });

  it("persists a PATCH and reflects it in GET", async () => {
    const patch = await call(
      "PATCH",
      "/settings",
      { company: { address: "1 Test Street, Manila" }, stock: { allowNegative: true, overReceiptTolerancePct: 5 } },
      admin
    );
    expect(patch.status).toBe(200);
    const result = await call("GET", "/settings", undefined, admin);
    const body = result.json as { company: Json; stock: Json };
    expect(body.company.address).toBe("1 Test Street, Manila");
    expect(body.stock).toEqual({ allowNegative: true, overReceiptTolerancePct: 5 });
  });

  it("lets a read-only role read but not change settings", async () => {
    const read = await call("GET", "/settings", undefined, auditor);
    expect(read.status).toBe(200);
    const write = await call("PATCH", "/settings", { stock: { allowNegative: true } }, auditor);
    expect(write.status).toBe(403);
  });

  it("rejects read-only fields and invalid values", async () => {
    expect((await call("PATCH", "/settings", { company: { baseCurrency: "USD" } }, admin)).status).toBe(400);
    expect((await call("PATCH", "/settings", { company: { timezone: "UTC" } }, admin)).status).toBe(400);
    expect((await call("PATCH", "/settings", { stock: { overReceiptTolerancePct: -1 } }, admin)).status).toBe(400);
    expect((await call("PATCH", "/settings", { stock: { overReceiptTolerancePct: 101 } }, admin)).status).toBe(400);
    expect((await call("PATCH", "/settings", { stock: { allowNegative: "yes" } }, admin)).status).toBe(400);
  });

  it("writes an audit log entry for a change", async () => {
    const patch = await call("PATCH", "/settings", { stock: { overReceiptTolerancePct: 7.5 } }, admin);
    expect(patch.status).toBe(200);
    const logs = await call("GET", "/audit-logs?action=settings.updated&pageSize=5", undefined, admin);
    expect(logs.status).toBe(200);
    const body = logs.json as { items?: unknown[]; data?: unknown[] };
    const rows = body.items ?? body.data ?? [];
    expect(rows.length).toBeGreaterThan(0);
  });
});

export {};
