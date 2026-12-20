import { BedStatus, ErStatus } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// ---------- Beds ----------
export class CreateBedDto {
  @IsString() @MinLength(1) @MaxLength(80) wardEn: string;
  @IsString() @MinLength(1) @MaxLength(80) wardAr: string;
  @IsString() @MinLength(1) @MaxLength(20) bedNumber: string;
}

export class UpdateBedDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) wardEn?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) wardAr?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(20) bedNumber?: string;
}

export class BedStatusDto {
  @IsEnum(BedStatus) status: BedStatus;
}

// ---------- Emergency ----------
export class ErIntakeDto {
  @IsUUID() patientId: string;
  @IsString() @MaxLength(120) arrivalEn: string;
  @IsString() @MaxLength(120) arrivalAr: string;
  @IsString() @MaxLength(200) complaintEn: string;
  @IsString() @MaxLength(200) complaintAr: string;
  @IsInt() @Min(1) @Max(5) acuity: number;
  /** Area inside the hospital (e.g. "Resus", "Majors"); the hospital itself is the staff member's facility. */
  @IsOptional() @IsString() @MaxLength(120) areaEn?: string;
  @IsOptional() @IsString() @MaxLength(120) areaAr?: string;
  @IsOptional() @IsObject() vitals?: Record<string, unknown>;
}

export class AdmitDto {
  @IsUUID() bedId: string;
}

export class ErStatusDto {
  @IsEnum(ErStatus) status: ErStatus;
}
