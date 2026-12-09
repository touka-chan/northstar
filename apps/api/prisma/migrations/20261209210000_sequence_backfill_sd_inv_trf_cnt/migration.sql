-- Backfill DocumentSequence for SD, INV, TRF and CNT from the existing numbers.
-- Same SQL as the earlier backfills: max numeric suffix per company/year.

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
