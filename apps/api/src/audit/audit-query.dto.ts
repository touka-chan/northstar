import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from "class-validator";

export class AuditQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  /** Branch code, e.g. MNL. Must be inside the caller's scope. */
  @IsOptional()
  @IsString()
  branch?: string;

  /** Substring match on the action, e.g. "login". */
  @IsOptional()
  @IsString()
  action?: string;

  @IsOptional()
  @IsIn(["Success", "Denied"])
  outcome?: "Success" | "Denied";
}
