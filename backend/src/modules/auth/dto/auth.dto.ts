import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(256)
  password!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName!: string;
}

export class LoginDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  trustedDeviceToken?: string;
}

export class VerifyEmailDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  challengeId!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;
}

export class ResendEmailOtpDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(256)
  newPassword!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  currentPassword!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(256)
  newPassword!: string;
}

export class EmailChangeRequestDto {
  @IsEmail()
  @MaxLength(191)
  newEmail!: string;
}

export class EmailChangeConfirmDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  challengeId!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;
}

export class MfaCodeDto {
  @IsString()
  @Length(6, 6)
  code!: string;
}

export class MfaVerifyChallengeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  challengeId!: string;

  @IsString()
  @MinLength(6)
  @MaxLength(20)
  code!: string;

  @IsOptional()
  @IsBoolean()
  trustDevice?: boolean;

  @IsOptional()
  @IsBoolean()
  isRecoveryCode?: boolean;
}

export class RefreshTokenDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  refreshToken?: string;
}

export class ReauthenticateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;
}

export class InviteEmployeeDto {
  @IsEmail()
  @MaxLength(191)
  email!: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissionCodes?: string[];
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(16)
  @MaxLength(256)
  token!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName!: string;

  @IsString()
  @MinLength(15)
  @MaxLength(256)
  password!: string;
}

export class VerifyDeviceDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  challengeId!: string;

  @IsString()
  @Length(6, 6)
  otp!: string;

  @IsOptional()
  @IsBoolean()
  trustDevice?: boolean;
}

export class PasskeyRenameDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}

export class PasskeyAuthOptionsDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(191)
  email?: string;
}

export class PasskeyVerifyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  challengeId!: string;

  response!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;
}

export class SecurityGuidanceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  question!: string;
}
