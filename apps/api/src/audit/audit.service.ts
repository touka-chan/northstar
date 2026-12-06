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

  async log(entry: AuditEntry): Promise<void> {
    await this.prisma.auditLog.create({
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
