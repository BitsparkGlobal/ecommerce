import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { maskIpAddress, parseUserAgent } from '../../common/utils/crypto.util';
import type { RequestWithCorrelation } from '../../common/middleware/correlation-id.middleware';
import { AuthService } from './auth.service';
import type { AuthUser, RequestMeta } from './auth.types';
import { CurrentUser, Permissions, Public, RequireRecentAuth } from './decorators/auth.decorators';
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  EmailChangeConfirmDto,
  EmailChangeRequestDto,
  ForgotPasswordDto,
  InviteEmployeeDto,
  LoginDto,
  MfaCodeDto,
  MfaVerifyChallengeDto,
  PasskeyAuthOptionsDto,
  PasskeyRenameDto,
  PasskeyVerifyDto,
  ReauthenticateDto,
  RefreshTokenDto,
  RegisterDto,
  ResendEmailOtpDto,
  ResetPasswordDto,
  SecurityGuidanceDto,
  VerifyDeviceDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from './guards/auth.guards';
import { MfaService } from './services/mfa.service';
import { PasskeyService } from './services/passkey.service';
import { type IssuedSessionTokens, SessionService } from './services/session.service';

const isProd = process.env.NODE_ENV === 'production';

function extractMeta(req: RequestWithCorrelation): RequestMeta {
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const device = parseUserAgent(userAgent);
  return {
    ip: req.ip,
    ipMasked: maskIpAddress(req.ip),
    userAgent,
    ...device,
    correlationId: req.correlationId,
  };
}

function setAuthCookies(res: Response, tokens: IssuedSessionTokens) {
  res.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: tokens.accessExpiresInSec * 1000,
  });
  res.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api/v1/auth',
    expires: tokens.refreshExpiresAt,
  });
}

function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE_NAME, { path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly passkeys: PasskeyService,
  ) {}

  @Public()
  @Post('register')
  register(@Body() dto: RegisterDto, @Req() req: RequestWithCorrelation) {
    return this.auth.register(dto, extractMeta(req));
  }

  @Public()
  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(
    @Body() dto: VerifyEmailDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyEmail(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Public()
  @Post('email/resend')
  @HttpCode(HttpStatus.OK)
  resendEmail(@Body() dto: ResendEmailOtpDto, @Req() req: RequestWithCorrelation) {
    return this.auth.resendEmailOtp(dto.email, extractMeta(req));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Public()
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @Body() dto: MfaVerifyChallengeDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyMfaLogin(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Public()
  @Post('devices/verify')
  @HttpCode(HttpStatus.OK)
  async verifyDevice(
    @Body() dto: VerifyDeviceDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyDevice(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawToken =
      dto.refreshToken ||
      (typeof (req as Request).cookies?.[REFRESH_COOKIE_NAME] === 'string'
        ? ((req as Request).cookies[REFRESH_COOKIE_NAME] as string)
        : '');
    const tokens = await this.sessions.rotateRefreshToken(rawToken, extractMeta(req));
    setAuthCookies(res, tokens);
    return { tokens };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revokeSession(user.sessionId, user.id, 'user_logout');
    clearAuthCookies(res);
    return { loggedOut: true };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.sessions.revokeAllSessions(user.id, undefined, 'logout_all');
    clearAuthCookies(res);
    return { loggedOutAll: true };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      roles: user.roles,
      permissions: user.permissions,
      hasMfaEnabled: user.hasMfaEnabled,
      mfaVerified: user.mfaVerified,
      dashboardRoute: user.dashboardRoute,
      accountStatus: user.accountStatus,
    };
  }

  @Get('state')
  state(@CurrentUser() user: AuthUser) {
    return {
      nextStep: 'AUTHENTICATED',
      redirectTo: user.dashboardRoute,
      mfaVerified: user.mfaVerified,
      hasMfaEnabled: user.hasMfaEnabled,
    };
  }

  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: RequestWithCorrelation) {
    return this.auth.forgotPassword(dto.email, extractMeta(req));
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: RequestWithCorrelation) {
    return this.auth.resetPassword(dto.token, dto.newPassword, extractMeta(req));
  }

  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.changePassword(user, dto.currentPassword, dto.newPassword);
    clearAuthCookies(res);
    return result;
  }

  @Post('email/change')
  @RequireRecentAuth(600)
  @HttpCode(HttpStatus.OK)
  requestEmailChange(@CurrentUser() user: AuthUser, @Body() dto: EmailChangeRequestDto) {
    return this.auth.requestEmailChange(user, dto.newEmail);
  }

  @Post('email/change/confirm')
  @HttpCode(HttpStatus.OK)
  confirmEmailChange(@CurrentUser() user: AuthUser, @Body() dto: EmailChangeConfirmDto) {
    return this.auth.confirmEmailChange(user, dto.challengeId, dto.otp);
  }

  @Post('mfa/setup')
  @RequireRecentAuth(600)
  @HttpCode(HttpStatus.OK)
  setupMfa(@CurrentUser() user: AuthUser) {
    return this.mfa.beginTotpSetup(user.id, user.email);
  }

  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  confirmMfa(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto) {
    return this.mfa.confirmTotpSetup(user.id, user.email, dto.code, user.displayName);
  }

  @Post('mfa/disable')
  @RequireRecentAuth(600)
  @HttpCode(HttpStatus.OK)
  disableMfa(@CurrentUser() user: AuthUser) {
    return this.mfa.disableTotp(user.id, user.email, user.roles, user.displayName);
  }

  @Post('recovery-codes/regenerate')
  @RequireRecentAuth(600)
  @HttpCode(HttpStatus.OK)
  regenerateRecoveryCodes(@CurrentUser() user: AuthUser) {
    return this.mfa.regenerateRecoveryCodes(user.id, user.email, user.displayName);
  }

  @Post('passkeys/registration/options')
  @RequireRecentAuth(600)
  @HttpCode(HttpStatus.OK)
  passkeyRegOptions(@CurrentUser() user: AuthUser) {
    return this.passkeys.createRegistrationOptions(user.id, user.email, user.displayName);
  }

  @Post('passkeys/registration/verify')
  @HttpCode(HttpStatus.OK)
  passkeyRegVerify(@CurrentUser() user: AuthUser, @Body() dto: PasskeyVerifyDto) {
    return this.passkeys.verifyRegistration({
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      challengeId: dto.challengeId,
      response: dto.response,
      name: dto.name,
    });
  }

  @Public()
  @Post('passkeys/authentication/options')
  @HttpCode(HttpStatus.OK)
  passkeyAuthOptions(@Body() dto: PasskeyAuthOptionsDto) {
    return this.passkeys.createAuthenticationOptions(dto.email);
  }

  @Public()
  @Post('passkeys/authentication/verify')
  @HttpCode(HttpStatus.OK)
  async passkeyAuthVerify(
    @Body() dto: PasskeyVerifyDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyPasskeyLogin(
      dto.challengeId,
      dto.response,
      extractMeta(req),
    );
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Get('passkeys')
  listPasskeys(@CurrentUser() user: AuthUser) {
    return this.passkeys.listPasskeys(user.id);
  }

  @Patch('passkeys/:id')
  renamePasskey(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PasskeyRenameDto,
  ) {
    return this.passkeys.renamePasskey(user.id, id, dto.name);
  }

  @Delete('passkeys/:id')
  @RequireRecentAuth(600)
  removePasskey(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.passkeys.removePasskey(user.id, user.email, user.displayName, id);
  }

  @Get('sessions')
  listSessions(@CurrentUser() user: AuthUser) {
    return this.sessions.listActiveSessions(user.id, user.sessionId);
  }

  @Delete('sessions/:id')
  revokeSession(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.sessions.revokeSession(id, user.id, 'remote_logout');
  }

  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.OK)
  async revokeOtherSessions(@CurrentUser() user: AuthUser) {
    await this.sessions.revokeAllSessions(user.id, user.sessionId, 'revoke_others');
    return { revokedOthers: true };
  }

  @Get('devices')
  listDevices(@CurrentUser() user: AuthUser) {
    return this.sessions.listTrustedDevices(user.id);
  }

  @Delete('devices/:id')
  removeDevice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.sessions.revokeTrustedDevice(user.id, id);
  }

  @Get('login-history')
  loginHistory(@CurrentUser() user: AuthUser, @Query('limit') limit?: string) {
    return this.auth.getLoginHistory(user.id, limit ? Number(limit) : 25);
  }

  @Get('security-events')
  securityEvents(@CurrentUser() user: AuthUser, @Query('limit') limit?: string) {
    return this.auth.getSecurityEvents(user.id, limit ? Number(limit) : 30);
  }

  @Post('invitations')
  @Permissions('employees.invite')
  inviteEmployee(@CurrentUser() user: AuthUser, @Body() dto: InviteEmployeeDto) {
    return this.auth.inviteEmployee(user, dto);
  }

  @Public()
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  async acceptInvitation(
    @Body() dto: AcceptInvitationDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.acceptInvitation(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Delete('invitations/:id')
  @Permissions('employees.invite')
  revokeInvitation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.auth.revokeInvitation(user, id);
  }

  @Public()
  @Post('setup/complete')
  @HttpCode(HttpStatus.OK)
  async completeOwnerSetup(
    @Body() dto: AcceptInvitationDto,
    @Req() req: RequestWithCorrelation,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.completeOwnerActivation(dto, extractMeta(req));
    if (result.tokens) setAuthCookies(res, result.tokens);
    return result;
  }

  @Post('reauthenticate')
  @HttpCode(HttpStatus.OK)
  reauthenticate(@CurrentUser() user: AuthUser, @Body() dto: ReauthenticateDto) {
    return this.auth.reauthenticate(user, dto.password);
  }

  @Post('guidance')
  @HttpCode(HttpStatus.OK)
  guidance(@CurrentUser() user: AuthUser, @Body() dto: SecurityGuidanceDto) {
    return this.auth.getSecurityGuidance(user, dto.question);
  }
}
