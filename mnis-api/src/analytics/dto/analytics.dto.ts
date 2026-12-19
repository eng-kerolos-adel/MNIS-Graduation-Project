import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class StrategicAssistantDto {
  @IsString() @MinLength(2) @MaxLength(800) prompt: string;
  @IsOptional() @IsIn(['ar', 'en']) locale?: 'ar' | 'en';
  @IsOptional() @IsString() @MaxLength(80) focusGovernorate?: string;
}

export class StrategicDirectiveDto {
  @IsString() @MaxLength(80) governorate: string;
  @IsIn(['ELEVATED', 'CRITICAL']) severity: 'ELEVATED' | 'CRITICAL';
  @IsString() @MinLength(3) @MaxLength(160) titleAr: string;
  @IsString() @MinLength(3) @MaxLength(160) titleEn: string;
  @IsString() @MinLength(5) @MaxLength(600) messageAr: string;
  @IsString() @MinLength(5) @MaxLength(600) messageEn: string;
}
