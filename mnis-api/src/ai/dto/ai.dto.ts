import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class AiAskDto {
  @IsString() @MinLength(2) @MaxLength(600) question: string;
  @IsOptional() @IsIn(['ar', 'en']) locale?: 'ar' | 'en';
}

export class AiForecastQueryDto {
  @IsOptional() @IsString() @Matches(/^[A-Z_]{2,32}$/) governorate?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z_]{2,32}$/) syndrome?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(28) horizon?: number;
}

export class FollowUpDto {
  @IsIn(['OPEN', 'IN_PROGRESS', 'DONE', 'REJECTED']) status:
    'OPEN' | 'IN_PROGRESS' | 'DONE' | 'REJECTED';
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}
