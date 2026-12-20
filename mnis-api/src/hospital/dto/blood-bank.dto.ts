import { BloodUnitStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export const BLOOD_COMPONENTS = [
  'PACKED_RBC',
  'WHOLE_BLOOD',
  'PLASMA',
  'PLATELETS',
  'CRYO',
] as const;

export class CreateBloodUnitDto {
  @IsIn(BLOOD_TYPES) bloodType: string;
  @IsOptional() @IsDateString() collectedAt?: string;
  @IsDateString() expiresAt: string;
  /** Bag barcode as printed on the bag (national, unique). */
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9-]{4,40}$/) unitCode?: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9-]{4,40}$/) bagBarcode?: string;
  @IsOptional() @IsIn(BLOOD_COMPONENTS) component?: string;
  @IsOptional() @IsInt() @Min(50) @Max(700) volumeMl?: number;
  @IsOptional() @IsString() @MaxLength(120) donorName?: string;
  @IsOptional() @IsString() @Matches(/^\d{14}$/) donorNid?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class UpdateBloodUnitDto {
  @IsEnum(BloodUnitStatus) status: BloodUnitStatus;
  /** Patient the unit was transfused to (required when status = USED). */
  @IsOptional() @IsUUID() usedForId?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class BloodBankQueryDto {
  @IsOptional() @IsIn(BLOOD_TYPES) bloodType?: string;
  @IsOptional() @IsEnum(BloodUnitStatus) status?: BloodUnitStatus;
}
