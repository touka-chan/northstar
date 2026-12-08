import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

/**
 * Retries a document write when its generated number collides (P2002).
 *
 * The callback must regenerate the number, so it wraps both the max+1 read and
 * the create (or the whole transaction). Retries are bounded and end in a clean
 * 409 - a number collision never surfaces as a 500.
 */
export async function withNumberRetry<T>(
  create: () => Promise<T>,
  refresh?: () => Promise<void>,
  attempts = 5
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await create();
    } catch (error) {
      const collision = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
      if (!collision) throw error;
      if (attempt >= attempts) {
        throw new ConflictException("Could not allocate a document number after several attempts; please retry");
      }
      if (refresh) await refresh();
    }
  }
}
