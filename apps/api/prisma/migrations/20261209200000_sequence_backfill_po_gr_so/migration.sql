-- Backfill DocumentSequence for PO, GR and SO from the existing numbers.
-- Same SQL as the earlier backfill: max numeric suffix per company/year.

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
SELECT gen_random_uuid()::text, s."companyId", 'SO', s.y, s.maxv
FROM (
  SELECT "companyId", CAST(split_part("number", '-', 2) AS INTEGER) AS y,
         MAX(CAST(split_part("number", '-', 3) AS INTEGER)) AS maxv
  FROM "SalesOrder" WHERE "number" ~ '^SO-[0-9]{4}-[0-9]+$'
  GROUP BY "companyId", CAST(split_part("number", '-', 2) AS INTEGER)
) s
ON CONFLICT ("companyId", "docType", "year") DO UPDATE
SET "lastValue" = GREATEST("DocumentSequence"."lastValue", EXCLUDED."lastValue");
