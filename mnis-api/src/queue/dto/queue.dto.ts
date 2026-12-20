import { VisitStatus } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateTicketDto {
  @IsUUID() patientId: string;
  @IsString() @MaxLength(200) reasonEn: string;
  @IsString() @MaxLength(200) reasonAr: string;
  @IsOptional() @IsBoolean() isEmergency?: boolean;
  @IsOptional() @IsUUID() doctorId?: string;
}

export class UpdateVisitStatusDto {
  @IsEnum(VisitStatus) status: VisitStatus;
  @IsOptional() @IsString() @MaxLength(300) vitalsSummary?: string;
}

export class CallNextDto {
  /** Another doctor of the same facility (hospital staff calling for a doctor). */
  @IsOptional() @IsUUID() doctorId?: string;
}
