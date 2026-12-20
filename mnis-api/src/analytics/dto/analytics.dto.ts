import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class StrategicDirectiveDto {
  @IsString() @MaxLength(80) governorate: string;
  @IsIn(['ELEVATED', 'CRITICAL']) severity: 'ELEVATED' | 'CRITICAL';
  @IsString() @MinLength(3) @MaxLength(160) titleAr: string;
  @IsString() @MinLength(3) @MaxLength(160) titleEn: string;
  @IsString() @MinLength(5) @MaxLength(600) messageAr: string;
  @IsString() @MinLength(5) @MaxLength(600) messageEn: string;
}
