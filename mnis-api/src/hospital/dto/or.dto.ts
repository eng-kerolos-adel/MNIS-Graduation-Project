import { OrCaseStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateOrCaseDto {
  @IsUUID() patientId: string;
  @IsUUID() surgeonId: string;
  @IsOptional() @IsUUID() bedId?: string;
  @IsString() @MinLength(2) @MaxLength(200) procedureEn: string;
  @IsString() @MinLength(2) @MaxLength(200) procedureAr: string;
  /** Operating theatre (e.g. "OR-2"). */
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) theaterNo?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) theaterCode?: string;
  @IsOptional() @IsDateString() scheduledStart?: string;
  @IsOptional() @IsDateString() scheduledAt?: string;
  @IsOptional() @IsDateString() scheduledEnd?: string;
  @IsOptional() @IsInt() @Min(15) @Max(1440) estimatedMins?: number;
  @IsOptional() @IsString() @MaxLength(120) anaesthesiaEn?: string;
  @IsOptional() @IsString() @MaxLength(120) anaesthesiaAr?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class UpdateOrCaseDto {
  @IsEnum(OrCaseStatus) status: OrCaseStatus;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class OrQueryDto {
  @IsOptional() @IsDateString() date?: string;
}
