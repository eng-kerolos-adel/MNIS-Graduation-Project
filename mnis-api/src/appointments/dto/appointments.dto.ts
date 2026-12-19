import { IsDateString, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';

export class ConfirmDto {
  @IsDateString() scheduledAt: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class DecideDto {
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class RedeemDto {
  @IsString() @Length(10, 10) code: string;
}
