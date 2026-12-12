import { Controller, Get, Param, Patch, Body } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";
import { SetRolesDto } from "./dto/set-roles.dto";
import { UsersService } from "./users.service";

@Controller()
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService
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
    return this.users.setRoles(targetId, dto, actor);
  }
}
