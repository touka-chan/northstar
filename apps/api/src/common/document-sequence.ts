import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

const MANILA_OFFSET_MINUTES = 8 * 60; // Asia/Manila, UTC+8, no DST

/** Calendar year of a timestamp in Asia/Manila. */
export function documentYear(date: Date): number {
  return new Date(date.getTime() + MANILA_OFFSET_MINUTES * 60_000).getUTCFullYear();
}

/**
 * Allocates the next document number from the per-company/type/year counter.
 *
 * The single upsert statement takes a row lock, so concurrent callers
 * serialize without advisory locks or retries:
 *   INSERT ... ON CONFLICT ... DO UPDATE SET lastValue = lastValue + 1 RETURNING
 */
export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  companyId: string,
  docType: string,
  prefix: string,
  date: Date
): Promise<string> {
  const year = documentYear(date);
  const rows = await tx.$queryRaw<{ lastValue: number }[]>`
    INSERT INTO "DocumentSequence" ("id", "companyId", "docType", "year", "lastValue")
    VALUES (${randomUUID()}, ${companyId}, ${docType}, ${year}, 1)
    ON CONFLICT ("companyId", "docType", "year")
    DO UPDATE SET "lastValue" = "DocumentSequence"."lastValue" + 1
    RETURNING "lastValue"
  `;
  const lastValue = rows[0].lastValue;
  return `${prefix}-${year}-${String(lastValue).padStart(4, "0")}`;
}
