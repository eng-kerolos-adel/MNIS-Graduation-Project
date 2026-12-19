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
} from 'class-validator';

export class BedStatusDto {
  @IsEnum(BedStatus) status: BedStatus;
}

export class ErIntakeDto {
  @IsUUID() patientId: string;
  @IsString() @MaxLength(120) arrivalEn: string;
  @IsString() @MaxLength(120) arrivalAr: string;
  @IsString() @MaxLength(200) complaintEn: string;
  @IsString() @MaxLength(200) complaintAr: string;
  @IsInt() @Min(1) @Max(5) acuity: number;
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
