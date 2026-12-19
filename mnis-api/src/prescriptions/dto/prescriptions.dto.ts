import { RxStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class RxItemDto {
  @IsString() @MaxLength(120) nameEn: string;
  @IsString() @MaxLength(120) nameAr: string;
  @IsOptional() @IsString() @MaxLength(60) form?: string;
  @IsString() @MaxLength(40) dose: string;
  @IsString() @MaxLength(120) frequencyEn: string;
  @IsString() @MaxLength(120) frequencyAr: string;
  @IsInt() @Min(1) @Max(365) durationDays: number;
  @IsInt() @Min(1) @Max(1000) quantity: number;
  @IsOptional() @IsBoolean() substitutionAllowed?: boolean;
  @IsOptional() @IsBoolean() isChronic?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(1000) monthlyAllowance?: number;
}

export class CreateRxDto {
  @IsUUID() patientId: string;
  @IsString() @MaxLength(200) diagnosisEn: string;
  @IsString() @MaxLength(200) diagnosisAr: string;
  @IsOptional() @IsString() @MaxLength(40) icd10?: string;
  @IsOptional() @IsBoolean() isChronic?: boolean;
  /** Pharmacy that will dispense it (the patient can change it from the app before dispensing). */
  @IsOptional() @IsUUID() pharmacyId?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RxItemDto)
  items: RxItemDto[];
}

export class ChangePharmacyDto {
  @IsUUID() pharmacyId: string;
}

export class RejectDto {
  @IsString() @MaxLength(300) reason: string;
}

export class RxQueryDto {
  @IsOptional() @IsEnum(RxStatus) status?: RxStatus;
  @IsOptional() @IsUUID() patientId?: string;
}
