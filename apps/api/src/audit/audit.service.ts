import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

export interface AuditEntry {
  actorId?: string;
  branchId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  outcome?: "Success" | "Denied";
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** With `tx`, the entry is written through the caller's transaction so it
   * commits or rolls back with the change it describes. */
  async log(entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    // Test hook: e2e tests set AUDIT_FAIL_SENTINEL and embed it in one
    // fixture to prove the change rolls back when the audit write fails.
    // Inert in production: the variable is ignored entirely there.
    const sentinel = process.env.NODE_ENV === "production" ? undefined : process.env.AUDIT_FAIL_SENTINEL;
    if (sentinel && `${entry.entityId ?? ""} ${JSON.stringify(entry.metadata ?? {})}`.includes(sentinel)) {
      throw new Error("Audit write failed (test hook)");
    }
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: {
        actorId: entry.actorId,
        branchId: entry.branchId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        outcome: entry.outcome ?? "Success",
        metadata: entry.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }
}
