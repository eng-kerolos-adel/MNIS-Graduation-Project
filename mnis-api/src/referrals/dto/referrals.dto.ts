import { ReferralStatus, ReferralTarget, ReferralUrgency } from '@prisma/client';
import {
  Equals,
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateReferralDto {
  @IsUUID()
  patientId: string;

  @IsOptional()
  @IsEnum(ReferralTarget)
  target?: ReferralTarget;

  @IsOptional()
  @IsEnum(ReferralTarget)
  targetType?: ReferralTarget;

  /** The specific hospital / lab / pharmacy that must receive the referral. */
  @IsUUID()
  targetFacilityId: string;

  /** Hospital department (optional; free-text departmentEn/Ar still accepted). */
  @IsOptional()
  @IsUUID()
  targetDepartmentId?: string;

  /** The doctor confirms the patient agreed to share their file with the receiving facility. */
  @IsBoolean()
  @Equals(true, { message: 'PATIENT_CONSENT_REQUIRED' })
  patientConsent: boolean;

  @IsEnum(ReferralUrgency)
  urgency: ReferralUrgency;

  @IsOptional() @IsString() @MaxLength(2000) reasonEn?: string;
  @IsOptional() @IsString() @MaxLength(2000) reasonAr?: string;
  @IsOptional() @IsString() @MaxLength(2000) clinicalNoteEn?: string;
  @IsOptional() @IsString() @MaxLength(2000) clinicalNoteAr?: string;
  @IsOptional() @IsString() @MaxLength(500) testPanel?: string;
  @IsOptional() @IsString() @MaxLength(500) medicationEn?: string;
  @IsOptional() @IsString() @MaxLength(500) medicationAr?: string;
  @IsOptional() @IsString() @MaxLength(500) departmentEn?: string;
  @IsOptional() @IsString() @MaxLength(500) departmentAr?: string;
}

export const ACTIONABLE_STATUSES = [
  ReferralStatus.ACCEPTED,
  ReferralStatus.REJECTED,
  ReferralStatus.IN_PROGRESS,
  ReferralStatus.COMPLETED,
] as const;

export class ActOnReferralDto {
  @IsIn(ACTIONABLE_STATUSES as unknown as string[])
  status: (typeof ACTIONABLE_STATUSES)[number];

  @IsOptional() @IsString() @MaxLength(2000) responseNoteEn?: string;
  @IsOptional() @IsString() @MaxLength(2000) responseNoteAr?: string;

  /** Outcome sent back to the referring doctor and the patient (required to complete). */
  @IsOptional() @IsString() @MaxLength(4000) resultSummaryEn?: string;
  @IsOptional() @IsString() @MaxLength(4000) resultSummaryAr?: string;
}
