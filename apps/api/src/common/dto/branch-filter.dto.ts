import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

/**
 * Optional branch narrowing for list queries: a branch code such as "MNL".
 * Shared by every branch-owned list so the parameter is identical everywhere
 * (the global ValidationPipe strips anything not declared here).
 */
export class BranchFilterDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @Matches(/^[A-Za-z0-9-]+$/, { message: "branch must be a branch code (letters, digits, hyphens)" })
  branch?: string;
}
