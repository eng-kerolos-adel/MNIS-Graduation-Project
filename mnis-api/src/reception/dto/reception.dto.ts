import { IsOptional, IsString, Length, MaxLength } from 'class-validator';

export class UpdateCitizenPhoneDto {
  @IsString()
  @MaxLength(20)
  phone: string;
}

export class UpdateCitizenAddressDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  governorate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  @IsString()
  @Length(3, 200)
  addressAr: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressEn?: string;
}

export class UpdateCitizenPhotoDto {
  @IsString()
  @Length(10, 2000000)
  photoUrl: string;
}

export class RequestCitizenDeletionDto {
  @IsString()
  @Length(3, 300)
  reason: string;
}

export class SendCitizenPushDto {
  @IsString()
  @Length(2, 120)
  titleAr: string;

  @IsString()
  @Length(2, 120)
  titleEn: string;

  @IsString()
  @Length(2, 500)
  bodyAr: string;

  @IsString()
  @Length(2, 500)
  bodyEn: string;
}
