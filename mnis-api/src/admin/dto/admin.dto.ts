import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { STAFF_ROLES } from '../admin.helpers';

export class CreateStaffDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsIn(STAFF_ROLES as unknown as string[]) role: (typeof STAFF_ROLES)[number];
  @IsString() @Length(2, 120) fullNameEn: string;
  @IsString() @Length(2, 120) fullNameAr: string;
  @IsOptional() @IsString() @MaxLength(60) licenseNo?: string;
  @IsOptional() @IsString() @MaxLength(120) specialityEn?: string;
  @IsOptional() @IsString() @MaxLength(120) specialityAr?: string;
  @IsOptional() @IsString() @MaxLength(160) facilityEn?: string;
  @IsOptional() @IsString() @MaxLength(160) facilityAr?: string;
  @IsOptional() @IsString() @MaxLength(80) governorate?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) district?: string;
  @IsOptional() @IsString() @MaxLength(200) addressEn?: string;
  @IsOptional() @IsString() @MaxLength(200) addressAr?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}

export class ActiveDto {
  @IsBoolean() isActive: boolean;
}

export class UpdateLocationDto {
  @IsString() @MaxLength(80) governorate: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) district?: string;
  @IsString() @Length(3, 200) addressAr: string;
  @IsOptional() @IsString() @MaxLength(200) addressEn?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsBoolean() applyToFacility?: boolean;
}

export class ReviewAddressChangeDto {
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class CreateFacilityBundleDto {
  @IsIn(['CLINIC', 'LAB', 'HOSPITAL', 'PHARMACY'])
  facilityType: 'CLINIC' | 'LAB' | 'HOSPITAL' | 'PHARMACY';

  @IsOptional()
  @IsIn(['ANALYSIS', 'RADIOLOGY'])
  labSubType?: 'ANALYSIS' | 'RADIOLOGY';

  @IsString()
  @Length(2, 160)
  facilityEn: string;

  @IsString()
  @Length(2, 160)
  facilityAr: string;

  @IsEmail()
  @MaxLength(254)
  primaryEmail: string;

  @IsString()
  @Length(2, 120)
  primaryNameEn: string;

  @IsString()
  @Length(2, 120)
  primaryNameAr: string;

  @IsOptional()
  @ValidateIf((_, v) => typeof v === 'string' && v.trim().length > 0)
  @IsEmail()
  @MaxLength(254)
  secondaryEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  secondaryNameEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  secondaryNameAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  specialityEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  specialityAr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  licenseNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  governorate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressEn?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressAr?: string;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

/** Filters for the searchable audit trail. All optional; results are newest first. */
export class AuditLogQueryDto {
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsString() @MaxLength(60) resourceType?: string;
  @IsOptional() @IsString() @MaxLength(100) resourceId?: string;
  @IsOptional() @IsString() @MaxLength(10) method?: string;
  /** Substring of the request path or auth event name (e.g. LOGIN_FAILED). */
  @IsOptional() @IsString() @MaxLength(120) path?: string;
  @IsOptional() @IsInt() @Min(100) @Max(599) @Type(() => Number) statusCode?: number;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  /** Keyset cursor: return rows strictly older than this timestamp (the last row's `at`). */
  @IsOptional() @IsDateString() before?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) @Type(() => Number) limit?: number;
}
