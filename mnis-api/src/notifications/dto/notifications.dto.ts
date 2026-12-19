import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

// --- DTOs ---
export class RegisterTokenDto {
  @IsString()
  token: string;

  @IsString()
  platform: string; // 'android' | 'ios'
}

export class UnregisterTokenDto {
  @IsString()
  token: string;
}

export class EmergencyAlertDto {
  @IsIn(['CRITICAL', 'URGENT'])
  severity: 'CRITICAL' | 'URGENT';

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  location: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  patientMti?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  details: string;
}
