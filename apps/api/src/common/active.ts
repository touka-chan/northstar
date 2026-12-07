import { BadRequestException } from "@nestjs/common";

/** BR-012: inactive master records cannot be used in new transactions. */
export function assertActive(record: { status: string } | null | undefined, label: string): void {
  if (!record || record.status !== "Active") {
    throw new BadRequestException(`${label} is inactive and cannot be used in new transactions`);
  }
}
