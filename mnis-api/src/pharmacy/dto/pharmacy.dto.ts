import { ClaimStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

// ---------- Inventory ----------
export class CreateDrugDto {
  @IsString() @MinLength(2) @MaxLength(160) nameEn: string;
  @IsString() @MinLength(2) @MaxLength(160) nameAr: string;
  @IsOptional() @IsString() @MaxLength(60) form?: string;
  /** Strength, appended to the name when not already in it (e.g. "500mg"). */
  @IsOptional() @IsString() @MaxLength(40) dose?: string;
  @IsOptional() @IsString() @MaxLength(60) batchNo?: string;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsInt() @Min(0) @Max(10_000_000) quantity: number;
  @IsInt() @Min(0) @Max(10_000_000) reorderAt: number;
  /** Selling price per unit in EGP (used for dispensing totals and insurance claims). */
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) unitCost?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) unitPrice?: number;
}

export class UpdateDrugDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) nameEn?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(60) form?: string;
  @IsOptional() @IsString() @MaxLength(60) batchNo?: string;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) quantity?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10_000_000) reorderAt?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1_000_000) unitCost?: number;
}

// ---------- Claims & settlements ----------
export class CreateClaimDto {
  @IsUUID() prescriptionId: string;
  @IsNumber() @Min(0) @Max(100) coveragePct: number;
}

export class ClaimsQueryDto {
  @IsOptional() @IsEnum(ClaimStatus) status?: ClaimStatus;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12) month?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2020) @Max(2100) year?: number;
}

export class RunSettlementDto {
  @IsInt() @Min(2020) @Max(2100) year: number;
  @IsInt() @Min(1) @Max(12) month: number;
}

// ---------- Chronic allowances ----------
export class DispenseAllowanceDto {
  @IsUUID() allowanceId: string;
  @IsInt() @Min(1) @Max(1000) quantity: number;
  /** Stock line of this pharmacy the units are taken from. */
  @IsUUID() inventoryId: string;
}

// ---------- Dispensing (used by prescriptions) ----------
export class StockAllocationDto {
  @IsUUID() itemId: string;
  @IsUUID() inventoryId: string;
}

export class DispenseDto {
  /** One stock line per prescription item. */
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StockAllocationDto)
  allocations: StockAllocationDto[];
}
