/**
 * Guards the document-sequence invariant after migrate + seed:
 * for every document type that uses nextDocumentNumber, the persisted
 * lastValue is >= the max numeric suffix of the existing documents, and the
 * next allocated number is greater than every existing number.
 */
import pg from "pg";

const CONNECTION = process.env.TEST_DATABASE_URL ?? "postgresql://northstar:northstar@localhost:5434/northstar_test";
const TYPES: [string, string][] = [
  ["QT", "Quotation"],
  ["PAY", "Payment"],
  ["PO", "PurchaseOrder"],
  ["GR", "GoodsReceipt"],
  ["SO", "SalesOrder"],
  ["SD", "SalesDispatch"],
  ["INV", "Invoice"],
  ["TRF", "Transfer"],
  ["CNT", "StockCount"],
];

describe("document sequence invariant (e2e)", () => {
  let db: pg.Client;

  beforeAll(async () => {
    db = new pg.Client({ connectionString: CONNECTION });
    await db.connect();
  });

  afterAll(async () => {
    await db.end();
  });

  it("lastValue is at least the max numeric suffix per company/year", async () => {
    for (const [docType, table] of TYPES) {
      const sequence = await db.query(
        'SELECT "companyId", year, "lastValue" FROM "DocumentSequence" WHERE "docType" = $1',
        [docType]
      );
      const source = await db.query(
        `SELECT "companyId", CAST(split_part(number, '-', 2) AS INTEGER) AS year,
                MAX(CAST(split_part(number, '-', 3) AS INTEGER)) AS maxv
         FROM "${table}" WHERE number ~ '^${docType}-[0-9]{4}-[0-9]+$'
         GROUP BY 1, 2`
      );
      if (source.rows.length === 0) continue;
      for (const row of source.rows) {
        const match = sequence.rows.find((entry) => entry.companyId === row.companyId && entry.year === row.year);
        expect({ docType, year: row.year, sequence: match?.lastValue ?? null }).toEqual({
          docType,
          year: row.year,
          sequence: row.maxv,
        });
      }
    }
  });

  it("the next allocated number is greater than every existing number", async () => {
    for (const [docType, table] of TYPES) {
      const sourceCount = await db.query(
        `SELECT COUNT(*)::int AS n FROM "${table}" WHERE number ~ '^${docType}-[0-9]{4}-[0-9]+$'`
      );
      if (sourceCount.rows[0].n === 0) continue;
      const sequenceRow = (await db.query('SELECT "companyId" FROM "DocumentSequence" WHERE "docType" = $1 LIMIT 1', [docType])).rows[0];
      expect(sequenceRow).toBeTruthy();
      const company = sequenceRow!.companyId;
      const year = new Date(Date.now() + 8 * 3600_000).getUTCFullYear();

      await db.query("BEGIN");
      const next = await db.query(
        `INSERT INTO "DocumentSequence" ("id","companyId","docType","year","lastValue")
         VALUES (gen_random_uuid()::text, $1, $2, $3, 1)
         ON CONFLICT ("companyId","docType","year")
         DO UPDATE SET "lastValue" = "DocumentSequence"."lastValue" + 1
         RETURNING "lastValue"`,
        [company, docType, year]
      );
      const max = await db.query(
        `SELECT COALESCE(MAX(CAST(split_part(number, '-', 3) AS INTEGER)), 0) AS maxv
         FROM "${table}" WHERE number ~ '^${docType}-[0-9]{4}-[0-9]+$'`
      );
      await db.query("ROLLBACK");

      expect(next.rows[0].lastValue).toBeGreaterThan(max.rows[0].maxv);
    }
  });
});

export {};
