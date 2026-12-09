-- Per-company, per-document-type, per-year counters (replaces max+1 numbering).

CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL,
    CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DocumentSequence_companyId_docType_year_key"
    ON "DocumentSequence"("companyId", "docType", "year");

-- Backfill from the existing numbers so no number is ever reissued.
-- Each block parses PREFIX-YYYY-NNNN and keeps the max suffix per company/year.

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'QT', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "Quotation" WHERE "number" ~ '^QT-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'PAY', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "Payment" WHERE "number" ~ '^PAY-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'PO', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "PurchaseOrder" WHERE "number" ~ '^PO-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'GR', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "GoodsReceipt" WHERE "number" ~ '^GR-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'SD', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "SalesDispatch" WHERE "number" ~ '^SD-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'INV', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "Invoice" WHERE "number" ~ '^INV-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'TRF', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "Transfer" WHERE "number" ~ '^TRF-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'CNT', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "StockCount" WHERE "number" ~ '^CNT-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");

INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
SELECT gen_random_uuid()::text, s."companyId", 'SO', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "SalesOrder" WHERE "number" ~ '^SO-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");
