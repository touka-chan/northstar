import { Type } from "class-transformer";
import { IsBoolean, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

export class CompanyPatchDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) displayName?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(200) legalName?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
}

export class StockPatchDto {
  @IsOptional() @IsBoolean() allowNegative?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) overReceiptTolerancePct?: number;
}

export class UpdateSettingsDto {
  @IsOptional() @ValidateNested() @Type(() => CompanyPatchDto) company?: CompanyPatchDto;
  @IsOptional() @ValidateNested() @Type(() => StockPatchDto) stock?: StockPatchDto;
}
