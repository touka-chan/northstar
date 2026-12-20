import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

export const ORG_STATUSES = ["Active", "Inactive"] as const;
export type OrgStatus = (typeof ORG_STATUSES)[number];

/** Codes: 2-10 characters, letters, digits and hyphen (stored uppercase). */
export const CODE_PATTERN = /^[A-Za-z0-9-]{2,10}$/;

export class CreateBranchDto {
  @IsString()
  @Matches(CODE_PATTERN, { message: "code must be 2-10 letters, digits or hyphens" })
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsIn(ORG_STATUSES)
  status?: OrgStatus;
}

export class UpdateBranchDto {
  @IsOptional()
  @IsString()
  @Matches(CODE_PATTERN, { message: "code must be 2-10 letters, digits or hyphens" })
  code?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsIn(ORG_STATUSES)
  status?: OrgStatus;
}

export class CreateWarehouseDto {
  @IsString()
  @Matches(CODE_PATTERN, { message: "code must be 2-10 letters, digits or hyphens" })
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  branchId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsIn(ORG_STATUSES)
  status?: OrgStatus;
}

export class UpdateWarehouseDto {
  @IsOptional()
  @IsString()
  @Matches(CODE_PATTERN, { message: "code must be 2-10 letters, digits or hyphens" })
  code?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  branchId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @IsIn(ORG_STATUSES)
  status?: OrgStatus;
}
