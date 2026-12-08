import { Prisma } from "@prisma/client";

export interface BalanceRef {
  productId: string;
  warehouseId: string;
}

export interface LockedBalance {
  id: string;
  onHand: number;
  reserved: number;
  inTransit: number;
}

/**
 * Locks every needed InventoryBalance row up front in ONE query ordered by
 * productId then warehouseId. Every posting flow uses this, so two flows that
 * touch the same rows always acquire them in the same order (no deadlock).
 */
export async function lockBalances(
  tx: Prisma.TransactionClient,
  refs: BalanceRef[]
): Promise<Map<string, LockedBalance>> {
  const unique = [
    ...new Map(refs.map((ref) => [`${ref.productId}:${ref.warehouseId}`, ref])).values(),
  ].sort((a, b) =>
    a.productId === b.productId
      ? a.warehouseId.localeCompare(b.warehouseId)
      : a.productId.localeCompare(b.productId)
  );
  if (unique.length === 0) return new Map();

  const values = Prisma.join(
    unique.map((ref) => Prisma.sql`(${ref.productId}::text, ${ref.warehouseId}::text)`)
  );
  const rows = await tx.$queryRaw<
    { id: string; product_id: string; warehouse_id: string; on_hand: number; reserved: number; in_transit: number }[]
  >`
    SELECT id, "productId" AS product_id, "warehouseId" AS warehouse_id,
           "onHand" AS on_hand, reserved, "inTransit" AS in_transit
    FROM "InventoryBalance"
    WHERE ("productId", "warehouseId") IN (${values})
    ORDER BY "productId", "warehouseId"
    FOR UPDATE
  `;

  return new Map(
    rows.map((row) => [
      `${row.product_id}:${row.warehouse_id}`,
      { id: row.id, onHand: row.on_hand, reserved: row.reserved, inTransit: row.in_transit },
    ])
  );
}

/**
 * Retries once on a PostgreSQL deadlock (40P01) instead of returning a 500.
 */
export async function withDeadlockRetry<T>(run: () => Promise<T>, attempts = 2): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const code = (error as { code?: string }).code;
      const isDeadlock =
        code === "40P01" ||
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034");
      if (!isDeadlock || attempt >= attempts) throw error;
    }
  }
}
