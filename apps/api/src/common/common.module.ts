import { ForbiddenException, Global, Injectable, Module } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "./auth-user";

/**
 * Branch data scope (SRS §4.1, BR-015). Access is by assignment: a user who is
 * assigned every branch is effectively company-wide.
 */
@Injectable()
export class BranchScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async isCompanyWide(companyId: string, branchIds: string[]): Promise<boolean> {
    const total = await this.prisma.branch.count({
      where: { companyId, status: "Active" },
    });
    return total > 0 && branchIds.length >= total;
  }

  assertBranch(user: AuthUser, branchId: string): void {
    if (!user.branchIds.includes(branchId)) {
      throw new ForbiddenException("Branch outside your scope");
    }
  }

  assertAnyBranch(user: AuthUser, branchIds: string[]): void {
    if (!branchIds.some((branchId) => user.branchIds.includes(branchId))) {
      throw new ForbiddenException("Branch outside your scope");
    }
  }
}

@Global()
@Module({
  providers: [BranchScopeService],
  exports: [BranchScopeService],
})
export class CommonModule {}
