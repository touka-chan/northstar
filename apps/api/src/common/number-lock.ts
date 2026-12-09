import { Prisma } from "@prisma/client";

/**
 * Serializes number allocation for a document family with a transaction-scoped
 * advisory lock. Always take it BEFORE reading the max number, inside the same
 * transaction as the insert.
 */
export async function lockNumberSequence(tx: Prisma.TransactionClient, key: string): Promise<void> {
  // $executeRaw avoids deserializing the function's void result.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
