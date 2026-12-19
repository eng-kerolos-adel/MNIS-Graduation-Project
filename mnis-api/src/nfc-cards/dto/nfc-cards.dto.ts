import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

// --- DTOs ---
export class PrintCardDto {
  @IsUUID()
  patientId: string;
}

export class RevokeCardDto {
  @IsEnum(['LOST', 'STOLEN', 'DAMAGED', 'REPLACED'])
  revokeReason: string;
}

export class VerifyCardDto {
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  token: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  uid?: string;
}

export class PrepareHardwareCardDto {
  @IsUUID()
  patientId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsEnum(['MIFARE_1K', 'MIFARE_UL'])
  cardType: 'MIFARE_1K' | 'MIFARE_UL';

  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;
}

export class ConfirmHardwareCardDto {
  @IsUUID()
  cardId: string;

  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsBoolean()
  verified: boolean;

  @IsOptional()
  @IsBoolean()
  locked?: boolean;
}

export class CardUidDto {
  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;
}

export class ScanHardwareCardDto {
  @IsString()
  @MinLength(8)
  @MaxLength(24)
  uid: string;

  @IsString()
  @MinLength(64)
  @MaxLength(64)
  token: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  cardType?: string;
}
