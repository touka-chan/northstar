import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { AuthUser } from "../common/auth-user";
import type { SetRolesDto } from "./dto/set-roles.dto";

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  async setRoles(targetId: string, dto: SetRolesDto, actor: AuthUser) {
    if (targetId === actor.id) {
      throw new BadRequestException("You cannot change your own roles");
    }
    const target = await this.prisma.user.findFirst({
      where: { id: targetId, companyId: actor.companyId },
    });
    if (!target) throw new NotFoundException("User not found");

    const roleIds = [...new Set(dto.roleIds)];
    const roles = await this.prisma.role.findMany({
      where: { id: { in: roleIds }, companyId: actor.companyId },
    });
    if (roles.length !== roleIds.length) {
      throw new BadRequestException("One or more roles are unknown");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: targetId } });
      await tx.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: targetId, roleId })) });
      await this.audit.log(
        {
          actorId: actor.id,
          action: "user.roles_changed",
          entityType: "User",
          entityId: targetId,
          metadata: { roleIds },
        },
        tx
      );
    });

    return { ok: true };
  }
}
