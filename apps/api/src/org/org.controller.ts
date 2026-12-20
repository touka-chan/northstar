import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { BranchScopeService } from "../common/common.module";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RequirePermissions } from "../common/decorators/require-permissions.decorator";
import type { AuthUser } from "../common/auth-user";
import { OrgService } from "./org.service";
import { CreateBranchDto, CreateWarehouseDto, UpdateBranchDto, UpdateWarehouseDto } from "./dto/org.dto";

@Controller()
export class OrgController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: BranchScopeService,
    private readonly org: OrgService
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

  @Post("branches")
  @RequirePermissions("branch.manage")
  createBranch(@Body() dto: CreateBranchDto, @CurrentUser() actor: AuthUser) {
    return this.org.createBranch(dto, actor);
  }

  @Patch("branches/:id")
  @RequirePermissions("branch.manage")
  updateBranch(@Param("id") id: string, @Body() dto: UpdateBranchDto, @CurrentUser() actor: AuthUser) {
    return this.org.updateBranch(id, dto, actor);
  }

  @Post("warehouses")
  @RequirePermissions("warehouse.manage")
  createWarehouse(@Body() dto: CreateWarehouseDto, @CurrentUser() actor: AuthUser) {
    return this.org.createWarehouse(dto, actor);
  }

  @Patch("warehouses/:id")
  @RequirePermissions("warehouse.manage")
  updateWarehouse(@Param("id") id: string, @Body() dto: UpdateWarehouseDto, @CurrentUser() actor: AuthUser) {
    return this.org.updateWarehouse(id, dto, actor);
  }

  @Get("warehouses")
  async warehouses(@CurrentUser() user: AuthUser, @Query("branch") branchCode?: string, @Query("status") status?: string) {
    // Default stays Active-only for existing consumers; management screens
    // pass ?status=All (or a specific status) to list inactive warehouses for
    // reactivation. Branch scoping is unchanged.
    const wanted = status ?? "Active";
    if (wanted !== "Active" && wanted !== "Inactive" && wanted !== "All") {
      throw new BadRequestException("status must be Active, Inactive or All");
    }
    const statusWhere = wanted === "All" ? {} : { status: wanted };
    if (branchCode) {
      const branch = await this.prisma.branch.findFirst({
        where: { companyId: user.companyId, code: branchCode },
      });
      if (!branch) throw new NotFoundException("Branch not found");
      this.scope.assertBranch(user, branch.id);
      return this.prisma.warehouse.findMany({
        where: { branchId: branch.id, ...statusWhere },
        orderBy: { code: "asc" },
      });
    }
    return this.prisma.warehouse.findMany({
      where: { branchId: { in: user.branchIds }, ...statusWhere },
      orderBy: { code: "asc" },
    });
  }
}
