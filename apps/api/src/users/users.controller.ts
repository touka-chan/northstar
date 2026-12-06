import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Body,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { SetRolesDto } from "./dto/set-roles.dto";

@Controller()
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService
  ) {}

  @Get("users")
  @RequirePermissions("user.manage")
  async list(@CurrentUser() actor: AuthUser) {
    const users = await this.prisma.user.findMany({
      where: { companyId: actor.companyId },
      include: {
        roles: { include: { role: true } },
        branchAccess: { include: { branch: true } },
        employee: true,
      },
      orderBy: { email: "asc" },
    });
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      status: user.status,
      name: user.employee ? `${user.employee.firstName} ${user.employee.lastName}` : null,
      roles: user.roles.map((entry) => ({ id: entry.role.id, name: entry.role.name })),
      branches: user.branchAccess.map((entry) => entry.branch.code),
      lastLoginAt: user.lastLoginAt,
    }));
  }

  @Get("roles")
  @RequirePermissions("user.manage")
  async roles(@CurrentUser() actor: AuthUser) {
    const roles = await this.prisma.role.findMany({
      where: { companyId: actor.companyId },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: "asc" },
    });
    return roles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      users: role._count.users,
      permissions: role.permissions.map((entry) => entry.permission.code).sort(),
    }));
  }

  @Patch("users/:id/roles")
  @RequirePermissions("user.manage")
  async setRoles(
    @Param("id") targetId: string,
    @Body() dto: SetRolesDto,
    @CurrentUser() actor: AuthUser
  ) {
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

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId: targetId } }),
      this.prisma.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: targetId, roleId })) }),
    ]);

    await this.audit.log({
      actorId: actor.id,
      action: "user.roles_changed",
      entityType: "User",
      entityId: targetId,
      metadata: { roleIds },
    });

    return { ok: true };
  }
}
