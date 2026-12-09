import { Type } from "class-transformer";
import { IsDateString, IsOptional, IsString } from "class-validator";

export class ReportQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  /** Branch code, e.g. MNL. Must be inside the caller's scope. */
  @IsOptional()
  @IsString()
  branch?: string;
}
