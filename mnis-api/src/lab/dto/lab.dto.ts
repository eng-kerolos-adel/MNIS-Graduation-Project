import { SamplePriority, SampleStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class OrderSampleDto {
  @IsUUID() patientId: string;
  @IsString() @MaxLength(120) panelEn: string;
  @IsString() @MaxLength(120) panelAr: string;
  @IsString() @MaxLength(120) sampleTypeEn: string;
  @IsString() @MaxLength(120) sampleTypeAr: string;
  @IsOptional() @IsEnum(SamplePriority) priority?: SamplePriority;
  @IsOptional() @IsUUID() targetLabUserId?: string;
}

export class SampleStatusDto {
  @IsEnum(SampleStatus) status: SampleStatus;
  @IsOptional() @IsString() @MaxLength(300) rejectReason?: string;
}

export class ResultRowDto {
  @IsString() @MaxLength(80) analyteEn: string;
  @IsString() @MaxLength(80) analyteAr: string;
  @IsNumber() value: number;
  @IsString() @MaxLength(20) unit: string;
  @IsNumber() refLow: number;
  @IsNumber() refHigh: number;
}

export class EnterResultsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ResultRowDto)
  rows: ResultRowDto[];
}

export class CreateConditionFlagDto {
  @IsUUID() patientId: string;
  @IsOptional() @IsUUID() sampleId?: string;
  @IsString() @MaxLength(160) conditionEn: string;
  @IsString() @MaxLength(160) conditionAr: string;
  @IsIn(['ALLERGY', 'CHRONIC_CONDITION']) conditionType: 'ALLERGY' | 'CHRONIC_CONDITION';
}

export class ReviewConditionFlagDto {
  @IsIn(['APPROVED', 'REJECTED']) status: 'APPROVED' | 'REJECTED';
  @IsOptional() @IsString() @MaxLength(300) reviewNote?: string;
}
