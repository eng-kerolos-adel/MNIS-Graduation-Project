import {
  IsNumber,
  IsString,
  IsInt,
  Min,
  Max,
  IsUUID,
  IsOptional,
  IsDateString,
} from 'class-validator';

// --- DTOs ---
export class CreateClaimDto {
  @IsUUID()
  prescriptionId: string;

  @IsNumber()
  @Min(0)
  @Max(100)
  coveragePct: number;
}

export class DispenseAllowanceDto {
  @IsUUID()
  allowanceId: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class RunSettlementDto {
  @IsInt()
  year: number;

  @IsInt()
  @Min(1)
  @Max(12)
  month: number;
}

export class CreateDrugDto {
  @IsString()
  nameEn: string;
  @IsString()
  nameAr: string;
  @IsString()
  @IsOptional()
  form?: string;
  @IsString()
  @IsOptional()
  dose?: string;
  @IsString()
  @IsOptional()
  batchNo?: string;
  @IsDateString()
  @IsOptional()
  expiryDate?: string;
  @IsInt()
  @Min(0)
  quantity: number;
  @IsInt()
  @Min(0)
  reorderAt: number;
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitCost?: number;
  @IsNumber()
  @Min(0)
  @IsOptional()
  unitPrice?: number;
}

export class UpdateDrugDto {
  @IsInt()
  @Min(0)
  @IsOptional()
  quantity?: number;
}
