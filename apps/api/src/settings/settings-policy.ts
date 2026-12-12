import { Prisma } from "@prisma/client";

export const KEY_OVER_RECEIPT = "stock.overReceiptTolerancePct";

/**
 * Reads a company's over-receipt tolerance (percent of the ordered quantity)
 * inside the caller's transaction, so the value used for validation is the
 * same one the posting sees. Missing or malformed rows fall back to 0.
 */
export async function readOverReceiptTolerancePct(
  tx: Prisma.TransactionClient,
  companyId: string
): Promise<number> {
  const row = await tx.companySetting.findUnique({
    where: { companyId_key: { companyId, key: KEY_OVER_RECEIPT } },
  });
  return typeof row?.value === "number" ? row.value : 0;
}
