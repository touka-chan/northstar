import { Controller, ForbiddenException, Get, NotFoundException, Query } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { BranchScopeService } from "../common/common.module";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { AuditQueryDto } from "./audit-query.dto";

@Controller("audit-logs")
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: BranchScopeService
  ) {}

  @Get()
  @RequirePermissions("audit_log.read")
  async list(@Query() query: AuditQueryDto, @CurrentUser() user: AuthUser) {
    const where: Prisma.AuditLogWhereInput = {};
    const companyWide = await this.scope.isCompanyWide(user.companyId, user.branchIds);

    if (query.branch) {
      const branch = await this.prisma.branch.findFirst({
        where: { companyId: user.companyId, code: query.branch },
      });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(user, branch.id);
      where.branchId = branch.id;
    } else if (!companyWide) {
      // Scoped users see their branches plus their own branch-less events
      // (sign-in, password reset) so the audit trail stays useful.
      where.OR = [{ branchId: { in: user.branchIds } }, { branchId: null, actorId: user.id }];
    }

    if (query.action) where.action = { contains: query.action, mode: "insensitive" };
    if (query.outcome) where.outcome = query.outcome;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actor: { select: { email: true } },
          branch: { select: { code: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: items.map((entry) => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        outcome: entry.outcome,
        actor: entry.actor?.email ?? "system",
        branch: entry.branch?.code ?? null,
        metadata: entry.metadata,
        createdAt: entry.createdAt,
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
