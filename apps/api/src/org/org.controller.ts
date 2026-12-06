import { Controller, Get, NotFoundException, Query } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { BranchScopeService } from "../common/common.module";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import type { AuthUser } from "../common/auth-user";

@Controller()
export class OrgController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: BranchScopeService
  ) {}

  @Get("company")
  company(@CurrentUser() user: AuthUser) {
    return this.prisma.company.findUnique({
      where: { id: user.companyId },
      select: { id: true, displayName: true, legalName: true, baseCurrency: true, timezone: true },
    });
  }

  @Get("branches")
  async branches(@CurrentUser() user: AuthUser) {
    const companyWide = await this.scope.isCompanyWide(user.companyId, user.branchIds);
    const branches = await this.prisma.branch.findMany({
      where: {
        companyId: user.companyId,
        ...(companyWide ? {} : { id: { in: user.branchIds } }),
      },
      include: {
        warehouses: {
          where: { status: "Active" },
          select: { id: true, code: true, name: true },
          orderBy: { code: "asc" },
        },
      },
      orderBy: { code: "asc" },
    });
    return branches.map((branch) => ({
      id: branch.id,
      code: branch.code,
      name: branch.name,
      address: branch.address,
      status: branch.status,
      warehouses: branch.warehouses,
    }));
  }

  @Get("warehouses")
  async warehouses(@CurrentUser() user: AuthUser, @Query("branch") branchCode?: string) {
    if (branchCode) {
      const branch = await this.prisma.branch.findFirst({
        where: { companyId: user.companyId, code: branchCode },
      });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(user, branch.id);
      return this.prisma.warehouse.findMany({
        where: { branchId: branch.id, status: "Active" },
        orderBy: { code: "asc" },
      });
    }
    return this.prisma.warehouse.findMany({
      where: { branchId: { in: user.branchIds }, status: "Active" },
      orderBy: { code: "asc" },
    });
  }
}
