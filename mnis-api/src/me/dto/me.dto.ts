import { AppointmentType } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsString,
  IsUUID,
  IsOptional,
  IsInt,
  Min,
  Max,
  IsDateString,
  Matches,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';

// --- DTOs ---
export class CreateAppointmentDto {
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsOptional()
  @IsUUID()
  labId?: string;

  @IsEnum(AppointmentType)
  type: AppointmentType;

  @IsDateString()
  preferredDate: string;

  @IsOptional()
  @IsString()
  preferredTime?: string;

  @IsString()
  reason: string;

  @IsOptional()
  @IsString()
  testPanel?: string;
}

export class CreateRenewalDto {
  @IsUUID()
  prescriptionId: string;
}

export class UploadDocumentDto {
  @IsString()
  label: string;

  @IsString()
  mimeType: string;

  @IsInt()
  @Min(1)
  @Max(5000000)
  fileSizeBytes: number;

  @IsString()
  fileBase64: string;
}

export class UpdateMyProfileDto {
  @IsOptional()
  @IsBoolean()
  organDonor?: boolean;
}

export class UpdateMedicationReminderDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true })
  scheduleTimes?: string[];
}
