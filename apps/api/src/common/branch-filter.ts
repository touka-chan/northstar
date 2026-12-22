import { BadRequestException } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";
import type { BranchScopeService } from "./common.module";
import type { AuthUser } from "./auth-user";

/**
 * Resolves the optional `branch` code filter shared by the branch-owned list
 * endpoints (same parameter name/format as the audit log filter).
 *
 * It can only NARROW: the caller keeps its own per-user scope clause, and this
 * helper only contributes a branch id the caller is allowed to see. Asking for
 * a branch outside the caller's assignment throws the usual 403 from
 * assertBranch (the BranchScopeService convention), so a scoped user can never
 * read another branch through the filter. Returns undefined for "all
 * branches"; an unknown code is a clean 400.
 */
export async function resolveBranchFilter(
  prisma: PrismaService,
  scope: BranchScopeService,
  actor: AuthUser,
  branchCode?: string
): Promise<string | undefined> {
  if (!branchCode) return undefined;
  const code = branchCode.trim().toUpperCase();
  const branch = await prisma.branch.findFirst({ where: { companyId: actor.companyId, code } });
  if (!branch) throw new BadRequestException(`Unknown branch ${code}`);
  scope.assertBranch(actor, branch.id);
  return branch.id;
}
