import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// ---------- Reagents ----------
export class CreateReagentDto {
  @IsString() @MinLength(2) @MaxLength(160) nameEn: string;
  @IsString() @MinLength(2) @MaxLength(160) nameAr: string;
  @IsOptional() @IsString() @MaxLength(60) catalogNo?: string;
  /** Older portal field name for catalogNo. */
  @IsOptional() @IsString() @MaxLength(60) code?: string;
  @IsNumber() @Min(0) @Max(10_000_000) quantity: number;
  @IsString() @MinLength(1) @MaxLength(20) unit: string;
  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000) lowStockAt?: number;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(120) supplierEn?: string;
  @IsOptional() @IsString() @MaxLength(120) supplierAr?: string;
}

export class UpdateReagentDto {
  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000) quantity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10_000_000) lowStockAt?: number;
  @IsOptional() @IsDateString() expiryDate?: string;
}

// ---------- Instruments & calibration ----------
export class CreateInstrumentDto {
  @IsString() @MinLength(2) @MaxLength(120) nameEn: string;
  @IsString() @MinLength(2) @MaxLength(120) nameAr: string;
  @IsOptional() @IsString() @MaxLength(60) serialNo?: string;
  /** Older portal field name for serialNo. */
  @IsOptional() @IsString() @MaxLength(60) code?: string;
  @IsOptional() @IsString() @MaxLength(120) locationEn?: string;
  @IsOptional() @IsString() @MaxLength(120) locationAr?: string;
  @IsOptional() @IsInt() @Min(1) @Max(730) calibIntervalDays?: number;
}

export class UpdateInstrumentDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nameEn?: string;
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(60) serialNo?: string;
  @IsOptional() @IsString() @MaxLength(120) locationEn?: string;
  @IsOptional() @IsString() @MaxLength(120) locationAr?: string;
  @IsOptional() @IsInt() @Min(1) @Max(730) calibIntervalDays?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export const CALIBRATION_RESULTS = ['PASS', 'FAIL', 'ADJUSTED'] as const;

export class CreateCalibrationDto {
  @IsIn(CALIBRATION_RESULTS) result: (typeof CALIBRATION_RESULTS)[number];
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

// ---------- Radiology ----------
export const RADIOLOGY_MODALITIES = [
  'X-Ray',
  'CT',
  'MRI',
  'Ultrasound',
  'Mammography',
  'Fluoroscopy',
  'Other',
] as const;
export const RADIOLOGY_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

export class UploadRadiologyDto {
  @IsUUID() patientId: string;
  @IsIn(RADIOLOGY_MODALITIES) modality: string;
  @IsString() @MinLength(2) @MaxLength(120) bodyPartEn: string;
  @IsString() @MinLength(2) @MaxLength(120) bodyPartAr: string;
  @IsOptional() @IsString() @MaxLength(200) titleEn?: string;
  @IsOptional() @IsString() @MaxLength(200) titleAr?: string;
  @IsOptional() @IsString() @MaxLength(5000) findingsEn?: string;
  @IsOptional() @IsString() @MaxLength(5000) findingsAr?: string;
  @IsIn(RADIOLOGY_MIME) mimeType: string;
  @IsOptional() @IsInt() @Min(1) fileSizeBytes?: number;
  /** Base64 file content (an optional data: URL prefix is removed). Max 5 MB decoded. */
  @IsString() @Matches(/^(data:[^;]+;base64,)?[A-Za-z0-9+/=\s]+$/) fileBase64: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class RadiologyQueryDto {
  @IsUUID() patientId: string;
}
