import { ReferralStatus, ReferralTarget, ReferralUrgency } from '@prisma/client';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateReferralDto {
  @IsUUID()
  patientId: string;

  @IsOptional()
  @IsEnum(ReferralTarget)
  target?: ReferralTarget;

  @IsOptional()
  @IsEnum(ReferralTarget)
  targetType?: ReferralTarget;

  @IsEnum(ReferralUrgency)
  urgency: ReferralUrgency;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reasonEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reasonAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  clinicalNoteEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  clinicalNoteAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  testPanel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  medicationEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  medicationAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  departmentEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  departmentAr?: string;
}

export class ActOnReferralDto {
  @IsEnum(ReferralStatus)
  status: ReferralStatus;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  responseNoteEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  responseNoteAr?: string;
}
