import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  /** Staff: email. Citizens: 14-digit national ID. */
  @IsString() @MinLength(5) @MaxLength(254) identifier: string;
  @IsString() @MinLength(8) @MaxLength(128) password: string;
}

export class RefreshDto {
  @IsOptional() @IsString() @MaxLength(200) refreshToken?: string;
}

export class ChangePasswordDto {
  @IsString() @MaxLength(128) currentPassword: string;
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'password must contain letters and digits' })
  newPassword: string;
}

export class VerifyPhoneDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  firebaseIdToken: string;
}

export class MfaVerifyDto {
  @IsString() @MinLength(20) @MaxLength(2048) mfaToken: string;
  /** Firebase ID token from a fresh SMS sign-in to the enrolled number. */
  @IsOptional() @IsString() @MinLength(20) @MaxLength(4096) firebaseIdToken?: string;
  /** One-time recovery code (XXXXX-XXXXX) when SMS is unavailable. */
  @IsOptional() @IsString() @MinLength(10) @MaxLength(20) recoveryCode?: string;
}

export class MfaEnableDto {
  @IsString() @MinLength(20) @MaxLength(4096) firebaseIdToken: string;
}

export class PasswordConfirmDto {
  @IsString() @MinLength(8) @MaxLength(128) password: string;
}
