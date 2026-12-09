/**
 * Integration tests for nextDocumentNumber: explicit dates, per-year counters,
 * Asia/Manila year boundaries, values past 9999 and parallel allocation.
 * Runs directly against the embedded test database (no HTTP).
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { documentYear, nextDocumentNumber } from "../src/common/document-sequence";

const CONNECTION = process.env.TEST_DATABASE_URL ?? "postgresql://northstar:northstar@localhost:5434/northstar_test";

describe("nextDocumentNumber (integration)", () => {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: CONNECTION }) });
  const base = `TST${Date.now()}`;
  let companyId: string;

  const at = (iso: string) => new Date(iso);
  const allocate = (docType: string, prefix: string, when: Date) =>
    prisma.$transaction((tx) => nextDocumentNumber(tx, companyId, docType, prefix, when));

  beforeAll(async () => {
    companyId = (await prisma.company.findFirstOrThrow()).id;
  });

  afterAll(async () => {
    await prisma.documentSequence.deleteMany({ where: { docType: { startsWith: base } } });
    await prisma.$disconnect();
  });

  it("keeps one counter per year", async () => {
    expect(await allocate(base + "A", "TSA", at("2025-06-01T00:00:00Z"))).toBe("TSA-2025-0001");
    expect(await allocate(base + "A", "TSA", at("2025-06-01T00:00:00Z"))).toBe("TSA-2025-0002");
    expect(await allocate(base + "A", "TSA", at("2026-06-01T00:00:00Z"))).toBe("TSA-2026-0001");
  });

  it("uses the Asia/Manila year at the boundary", () => {
    expect(documentYear(at("2026-12-31T23:30:00Z"))).toBe(2027);
    expect(documentYear(at("2026-12-31T15:00:00Z"))).toBe(2026);
  });

  it("continues past 9999", async () => {
    const when = at("2027-06-01T00:00:00Z");
    await allocate(base + "C", "TSC", when);
    await prisma.$executeRaw`
      UPDATE "DocumentSequence" SET "lastValue" = 9999
      WHERE "companyId" = ${companyId} AND "docType" = ${base + "C"} AND year = ${documentYear(when)}
    `;
    expect(await allocate(base + "C", "TSC", when)).toBe("TSC-2027-10000");
  });

  it("allocates 15 unique consecutive numbers in parallel", async () => {
    const when = at("2026-06-01T00:00:00Z");
    const numbers = await Promise.all(Array.from({ length: 15 }, () => allocate(base + "D", "TSD", when)));
    const suffixes = numbers.map((number) => Number(number.split("-").pop())).sort((a, b) => a - b);
    expect(new Set(numbers).size).toBe(15);
    expect(suffixes).toEqual(Array.from({ length: 15 }, (_, index) => index + 1));
  });
});

export {};
