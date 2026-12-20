import { FacilityType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class FacilityQueryDto {
  @IsOptional() @IsEnum(FacilityType) type?: FacilityType;
  @IsOptional() @IsString() @MaxLength(60) governorate?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  /** Admin screens also list deactivated facilities. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  includeInactive?: boolean;
}

export class CreateFacilityDto {
  @IsEnum(FacilityType) type: FacilityType;
  @IsString() @Length(2, 160) nameEn: string;
  @IsString() @Length(2, 160) nameAr: string;
  @IsOptional() @IsString() @MaxLength(60) governorate?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) district?: string;
  @IsOptional() @IsString() @MaxLength(300) addressEn?: string;
  @IsOptional() @IsString() @MaxLength(300) addressAr?: string;
  @IsOptional() @IsLatitude() latitude?: number;
  @IsOptional() @IsLongitude() longitude?: number;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
}

export class UpdateFacilityDto {
  @IsOptional() @IsString() @Length(2, 160) nameEn?: string;
  @IsOptional() @IsString() @Length(2, 160) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(60) governorate?: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() @MaxLength(80) district?: string;
  @IsOptional() @IsString() @MaxLength(300) addressEn?: string;
  @IsOptional() @IsString() @MaxLength(300) addressAr?: string;
  @IsOptional() @IsLatitude() latitude?: number;
  @IsOptional() @IsLongitude() longitude?: number;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class DepartmentDto {
  @IsString() @Length(2, 120) nameEn: string;
  @IsString() @Length(2, 120) nameAr: string;
}

export class UpdateDepartmentDto {
  @IsOptional() @IsString() @Length(2, 120) nameEn?: string;
  @IsOptional() @IsString() @Length(2, 120) nameAr?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class AssignRecordsDto {
  @IsString() @Length(36, 36) facilityId: string;
  @IsString() @MaxLength(40) kind: string;
}
