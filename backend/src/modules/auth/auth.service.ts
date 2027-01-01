import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateSecureToken,
  hashPassword,
  hmacDigest,
  needsPasswordRehash,
  normalizeEmail,
  validatePasswordPolicy,
  verifyPassword,
} from '../../common/utils/crypto.util';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import {
  IdentityService,
  isPrivilegedStaffRole,
  resolveDashboardRoute,
  ROLE_CODES,
} from '../identity/identity.service';
import { resolveFrontendOrigin } from '../../config/env.schema';
import { MailService } from '../mail/mail.service';
import { SecurityService } from '../security/security.service';
import type { AuthNextStep, AuthUser, RequestMeta } from './auth.types';
import { ChallengeService } from './services/challenge.service';
import { MfaService } from './services/mfa.service';
import { PasskeyService } from './services/passkey.service';
import { type IssuedSessionTokens, SessionService } from './services/session.service';

export interface AuthResponse {
  nextStep: AuthNextStep;
  challengeId?: string;
  redirectTo?: string;
  user?: {
    id: string;
    email: string;
    displayName: string;
    roles: string[];
    permissions: string[];
    hasMfaEnabled: boolean;
    mfaVerified: boolean;
    dashboardRoute: string;
  };
  tokens?: IssuedSessionTokens;
  trustedDeviceToken?: string;
  message?: string;
}

@Injectable()
export class AuthService {
  private readonly frontendUrl: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly identity: IdentityService,
    private readonly security: SecurityService,
    private readonly mail: MailService,
    private readonly sessions: SessionService,
    private readonly challenges: ChallengeService,
    private readonly mfa: MfaService,
    private readonly passkeys: PasskeyService,
  ) {
    this.frontendUrl = resolveFrontendOrigin({
      NODE_ENV: this.config.get('NODE_ENV', { infer: true }),
      FRONTEND_URL: this.config.get('FRONTEND_URL', { infer: true }),
    }).replace(/\/+$/, '');
    this.refreshSecret =
      this.config.get('REFRESH_TOKEN_SECRET', { infer: true }) ??
      'dev-only-insecure-refresh-secret-change-me';
  }

  private async enforceLimit(key: string, limit: number, windowSec: number, message: string) {
    const result = await this.security.checkRateLimit(key, limit, windowSec);
    if (!result.allowed) {
      throw new HttpException(
        { message, retryAfterSec: result.retryAfterSec },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private toUserSummary(params: {
    id: string;
    email: string;
    displayName: string;
    roles: string[];
    permissions: string[];
    hasMfaEnabled: boolean;
    mfaVerified: boolean;
  }) {
    return {
      ...params,
      dashboardRoute: resolveDashboardRoute(params.roles),
    };
  }

  async register(
    input: { email: string; password: string; displayName: string },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const normalizedEmail = normalizeEmail(input.email);
    await this.enforceLimit(
      `reg:ip:${meta.ipMasked}`,
      10,
      3600,
      'Too many registration attempts. Please try again later.',
    );

    const policy = validatePasswordPolicy(input.password, normalizedEmail);
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    await this.identity.ensureBaseRolesAndPermissions();

    const existing = await this.prisma.user.findUnique({
      where: { normalizedEmail },
      include: { profile: true },
    });

    // Prevent account enumeration and never overwrite an existing password.
    if (existing) {
      if (existing.accountStatus === 'PENDING_VERIFICATION') {
        const otp = await this.challenges.createOtpChallenge({
          userId: existing.id,
          email: normalizedEmail,
          purpose: 'EMAIL_VERIFY',
        });
        await this.mail.queueEmail({
          idempotencyKey: `email-verify:${otp.challengeId}`,
          recipientEmail: existing.email,
          templateKey: 'EMAIL_VERIFICATION_OTP',
          data: {
            displayName: existing.profile?.displayName,
            otp: otp.otp,
            expiresInMinutes: Math.round(this.config.get('AUTH_OTP_TTL_SEC', { infer: true }) / 60),
          },
          expiresAt: otp.expiresAt,
        });
        return {
          nextStep: 'EMAIL_VERIFICATION_REQUIRED',
          challengeId: otp.challengeId,
          message: 'Please enter the verification code sent to your email.',
        };
      }
      return {
        nextStep: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'If this email is eligible, a verification code has been sent.',
      };
    }

    const passwordHash = await hashPassword(input.password);
    const userRole = await this.prisma.role.findUniqueOrThrow({
      where: { code: ROLE_CODES.USER },
    });

    const user = await this.prisma.user.create({
      data: {
        email: input.email.trim(),
        normalizedEmail,
        passwordHash,
        accountStatus: 'PENDING_VERIFICATION',
        profile: { create: { displayName: input.displayName.trim() } },
        roles: { create: { roleId: userRole.id } },
      },
    });

    const otp = await this.challenges.createOtpChallenge({
      userId: user.id,
      email: normalizedEmail,
      purpose: 'EMAIL_VERIFY',
    });

    await this.security.recordEvent({
      subjectUserId: user.id,
      eventType: 'REGISTRATION_INITIATED',
      result: 'SUCCESS',
      ipMasked: meta.ipMasked,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    await this.mail.queueEmail({
      idempotencyKey: `email-verify:${otp.challengeId}`,
      recipientEmail: user.email,
      templateKey: 'EMAIL_VERIFICATION_OTP',
      data: {
        displayName: input.displayName.trim(),
        otp: otp.otp,
        expiresInMinutes: Math.round(this.config.get('AUTH_OTP_TTL_SEC', { infer: true }) / 60),
      },
      expiresAt: otp.expiresAt,
    });

    return {
      nextStep: 'EMAIL_VERIFICATION_REQUIRED',
      challengeId: otp.challengeId,
      message: 'Please enter the verification code sent to your email.',
    };
  }

  async verifyEmail(
    input: { challengeId: string; otp: string },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const verified = await this.challenges.verifyAndConsumeOtp({
      challengeId: input.challengeId,
      purpose: 'EMAIL_VERIFY',
      otp: input.otp,
    });

    if (!verified.userId) {
      throw new BadRequestException('Invalid verification challenge.');
    }

    const now = new Date();
    const user = await this.prisma.user.update({
      where: { id: verified.userId },
      data: {
        accountStatus: 'ACTIVE',
        emailVerifiedAt: now,
        firstLoginAt: now,
        lastLoginAt: now,
      },
      include: { profile: true },
    });

    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    const hasMfaEnabled = await this.mfa.hasEnabledMfa(user.id);
    const tokens = await this.sessions.createSession({
      userId: user.id,
      roles,
      authenticationVersion: user.authenticationVersion,
      mfaVerified: false,
      rememberMe: false,
      meta,
    });

    await this.security.recordEvent({
      subjectUserId: user.id,
      sessionId: tokens.sessionId,
      eventType: 'EMAIL_VERIFIED',
      result: 'SUCCESS',
      ipMasked: meta.ipMasked,
      userAgent: meta.userAgent,
      correlationId: meta.correlationId,
    });

    await this.mail.queueEmail({
      idempotencyKey: `welcome:${user.id}`,
      recipientEmail: user.email,
      templateKey: 'WELCOME',
      data: { displayName: user.profile?.displayName },
    });

    return {
      nextStep: 'AUTHENTICATED',
      redirectTo: resolveDashboardRoute(roles),
      user: this.toUserSummary({
        id: user.id,
        email: user.email,
        displayName: user.profile?.displayName ?? user.email,
        roles,
        permissions,
        hasMfaEnabled,
        mfaVerified: false,
      }),
      tokens,
    };
  }

  async resendEmailOtp(
    email: string,
    meta: RequestMeta,
  ): Promise<{ challengeId?: string; message: string }> {
    const normalizedEmail = normalizeEmail(email);
    const cooldownSec = this.config.get('AUTH_OTP_RESEND_COOLDOWN_SEC', { infer: true });
    await this.enforceLimit(
      `otp-resend:${normalizedEmail}`,
      1,
      cooldownSec,
      `Please wait ${cooldownSec} seconds before requesting another code.`,
    );
    await this.enforceLimit(
      `otp-resend:ip:${meta.ipMasked}`,
      10,
      3600,
      'Too many verification code requests.',
    );

    const user = await this.prisma.user.findUnique({
      where: { normalizedEmail },
      include: { profile: true },
    });

    if (user && user.accountStatus === 'PENDING_VERIFICATION') {
      const otp = await this.challenges.createOtpChallenge({
        userId: user.id,
        email: normalizedEmail,
        purpose: 'EMAIL_VERIFY',
      });
      await this.mail.queueEmail({
        idempotencyKey: `email-resend:${otp.challengeId}`,
        recipientEmail: user.email,
        templateKey: 'EMAIL_VERIFICATION_RESEND',
        data: {
          displayName: user.profile?.displayName,
          otp: otp.otp,
          expiresInMinutes: Math.round(this.config.get('AUTH_OTP_TTL_SEC', { infer: true }) / 60),
        },
        expiresAt: otp.expiresAt,
      });
      return {
        challengeId: otp.challengeId,
        message: 'A new verification code has been sent to your email.',
      };
    }

    return { message: 'If your account requires verification, a new code has been sent.' };
  }

  async login(
    input: {
      email: string;
      password: string;
      rememberMe?: boolean;
      trustedDeviceToken?: string;
    },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const normalizedEmail = normalizeEmail(input.email);
    await this.enforceLimit(
      `login:ip:${meta.ipMasked}`,
      20,
      900,
      'Too many sign-in attempts. Please wait and try again.',
    );
    await this.enforceLimit(
      `login:acct:${normalizedEmail}`,
      10,
      900,
      'Too many sign-in attempts for this account. Please try again later.',
    );

    const user = await this.prisma.user.findUnique({
      where: { normalizedEmail },
      include: { profile: true },
    });

    if (!user || !user.passwordHash) {
      await this.security.recordEvent({
        eventType: 'LOGIN_FAILED',
        result: 'FAILURE',
        riskLevel: 'LOW',
        ipMasked: meta.ipMasked,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException('Invalid email or password.');
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      return {
        nextStep: 'TEMPORARILY_LOCKED',
        message: 'Your account is temporarily locked due to repeated failed attempts.',
      };
    }

    if (user.accountStatus === 'SUSPENDED') {
      throw new ForbiddenException('Your account has been suspended.');
    }

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= 5;
      const lockMinutes = shouldLock ? Math.min(60, 5 * 2 ** Math.max(0, nextCount - 5)) : 0;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil: shouldLock
            ? new Date(now.getTime() + lockMinutes * 60_000)
            : user.lockedUntil,
        },
      });

      await this.security.recordEvent({
        subjectUserId: user.id,
        eventType: shouldLock ? 'ACCOUNT_TEMPORARILY_LOCKED' : 'LOGIN_FAILED',
        result: shouldLock ? 'BLOCKED' : 'FAILURE',
        riskLevel: shouldLock ? 'HIGH' : 'LOW',
        ipMasked: meta.ipMasked,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      if (shouldLock) {
        await this.mail.queueEmail({
          idempotencyKey: `locked:${user.id}:${Math.floor(now.getTime() / 600_000)}`,
          recipientEmail: user.email,
          templateKey: 'ACCOUNT_LOCKED',
          data: { displayName: user.profile?.displayName, timestamp: now.toISOString() },
        });
        return {
          nextStep: 'TEMPORARILY_LOCKED',
          message: 'Too many failed attempts. Your account has been temporarily locked.',
        };
      }

      throw new UnauthorizedException('Invalid email or password.');
    }

    if (needsPasswordRehash(user.passwordHash)) {
      const rehashed = await hashPassword(input.password);
      void this.prisma.user
        .update({ where: { id: user.id }, data: { passwordHash: rehashed } })
        .catch(() => undefined);
    }

    if (user.accountStatus === 'PENDING_VERIFICATION') {
      const otp = await this.challenges.createOtpChallenge({
        userId: user.id,
        email: normalizedEmail,
        purpose: 'EMAIL_VERIFY',
      });
      await this.mail.queueEmail({
        idempotencyKey: `email-verify:${otp.challengeId}`,
        recipientEmail: user.email,
        templateKey: 'EMAIL_VERIFICATION_OTP',
        data: { displayName: user.profile?.displayName, otp: otp.otp, expiresInMinutes: 5 },
        expiresAt: otp.expiresAt,
      });
      return {
        nextStep: 'EMAIL_VERIFICATION_REQUIRED',
        challengeId: otp.challengeId,
        message: 'Please verify your email address before signing in.',
      };
    }

    if (user.accountStatus === 'PENDING_SETUP') {
      return {
        nextStep: 'PASSWORD_SETUP_REQUIRED',
        message: 'Please complete account setup using your activation link.',
      };
    }

    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    const isStaff = isPrivilegedStaffRole(roles);
    const hasMfaEnabled = await this.mfa.hasEnabledMfa(user.id);

    // Mandatory MFA enrollment for OWNER and EMPLOYEE before dashboard access.
    if (isStaff && !hasMfaEnabled) {
      const tokens = await this.sessions.createSession({
        userId: user.id,
        roles,
        authenticationVersion: user.authenticationVersion,
        mfaVerified: false,
        rememberMe: false,
        meta,
      });
      return {
        nextStep: 'MFA_SETUP_REQUIRED',
        redirectTo: '/auth/setup-2fa',
        user: this.toUserSummary({
          id: user.id,
          email: user.email,
          displayName: user.profile?.displayName ?? user.email,
          roles,
          permissions,
          hasMfaEnabled: false,
          mfaVerified: false,
        }),
        tokens,
      };
    }

    if (hasMfaEnabled) {
      const { challengeId } = await this.challenges.createSimpleChallenge({
        userId: user.id,
        email: normalizedEmail,
        purpose: 'MFA_LOGIN',
        ttlSec: 300,
        metadata: { rememberMe: Boolean(input.rememberMe) },
      });
      return {
        nextStep: 'MFA_VERIFICATION_REQUIRED',
        challengeId,
        message: 'Enter your authenticator code or a recovery code.',
      };
    }

    const hasTrustedDevice = await this.sessions.isTrustedDevice(user.id, input.trustedDeviceToken);
    const priorSessions = await this.prisma.session.count({ where: { userId: user.id } });
    const risk = this.security.evaluateLoginRisk({
      isNewDevice: priorSessions > 0 && !hasTrustedDevice,
      failedLoginCount: user.failedLoginCount,
      isPrivilegedStaff: isStaff,
      hasTrustedDevice,
      recentMfaFailure: false,
    });

    if (risk.requireDeviceVerification) {
      const otp = await this.challenges.createOtpChallenge({
        userId: user.id,
        email: normalizedEmail,
        purpose: 'DEVICE_VERIFY',
        metadata: { rememberMe: Boolean(input.rememberMe) },
      });
      await this.mail.queueEmail({
        idempotencyKey: `device-otp:${otp.challengeId}`,
        recipientEmail: user.email,
        templateKey: 'NEW_DEVICE_LOGIN',
        data: {
          displayName: user.profile?.displayName,
          otp: otp.otp,
          expiresInMinutes: 5,
          browser: meta.browser,
          os: meta.os,
          device: meta.deviceType,
          ipMasked: meta.ipMasked,
          timestamp: now.toISOString(),
        },
        expiresAt: otp.expiresAt,
      });
      return {
        nextStep: 'DEVICE_VERIFICATION_REQUIRED',
        challengeId: otp.challengeId,
        message: 'We sent a verification code to confirm this new device.',
      };
    }

    return this.finalizeLogin({
      user,
      roles,
      permissions,
      hasMfaEnabled,
      mfaVerified: false,
      rememberMe: Boolean(input.rememberMe),
      meta,
      isNewDevice: priorSessions > 0 && !hasTrustedDevice,
    });
  }

  private async finalizeLogin(params: {
    user: {
      id: string;
      email: string;
      authenticationVersion: number;
      firstLoginAt: Date | null;
      profile: { displayName: string } | null;
    };
    roles: string[];
    permissions: string[];
    hasMfaEnabled: boolean;
    mfaVerified: boolean;
    rememberMe: boolean;
    meta: RequestMeta;
    isNewDevice: boolean;
    trustDevice?: boolean;
  }): Promise<AuthResponse> {
    const now = new Date();
    const isFirstLogin = !params.user.firstLoginAt;

    await this.prisma.user.update({
      where: { id: params.user.id },
      data: {
        failedLoginCount: 0,
        lockedUntil: null,
        firstLoginAt: params.user.firstLoginAt ?? now,
        lastLoginAt: now,
      },
    });

    const tokens = await this.sessions.createSession({
      userId: params.user.id,
      roles: params.roles,
      authenticationVersion: params.user.authenticationVersion,
      mfaVerified: params.mfaVerified,
      rememberMe: params.rememberMe,
      meta: params.meta,
    });

    const trustedDeviceToken = params.trustDevice
      ? await this.sessions.createTrustedDevice(params.user.id, params.meta)
      : undefined;

    await this.security.recordEvent({
      subjectUserId: params.user.id,
      sessionId: tokens.sessionId,
      eventType: isFirstLogin ? 'FIRST_LOGIN_SUCCEEDED' : 'LOGIN_SUCCEEDED',
      result: 'SUCCESS',
      ipMasked: params.meta.ipMasked,
      userAgent: params.meta.userAgent,
      correlationId: params.meta.correlationId,
    });

    const templateKey = isFirstLogin
      ? 'FIRST_LOGIN'
      : params.isNewDevice
        ? 'NEW_DEVICE_LOGIN'
        : 'SUBSEQUENT_LOGIN';

    await this.mail.queueEmail({
      idempotencyKey: `login:${tokens.sessionId}`,
      recipientEmail: params.user.email,
      templateKey,
      data: {
        displayName: params.user.profile?.displayName,
        timestamp: now.toISOString(),
        timezone: 'UTC',
        browser: params.meta.browser,
        os: params.meta.os,
        device: params.meta.deviceType,
        ipMasked: params.meta.ipMasked,
        actionUrl: `${this.frontendUrl}/account/security`,
        actionLabel: 'Review account security',
      },
    });

    return {
      nextStep: 'AUTHENTICATED',
      redirectTo: resolveDashboardRoute(params.roles),
      user: this.toUserSummary({
        id: params.user.id,
        email: params.user.email,
        displayName: params.user.profile?.displayName ?? params.user.email,
        roles: params.roles,
        permissions: params.permissions,
        hasMfaEnabled: params.hasMfaEnabled,
        mfaVerified: params.mfaVerified,
      }),
      tokens,
      trustedDeviceToken,
    };
  }

  async verifyMfaLogin(
    input: { challengeId: string; code: string; trustDevice?: boolean; isRecoveryCode?: boolean },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const challenge = await this.challenges.getActiveChallenge(input.challengeId, 'MFA_LOGIN');
    if (!challenge.userId) {
      throw new BadRequestException('Invalid MFA challenge.');
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: challenge.userId },
      include: { profile: true },
    });

    const verified = input.isRecoveryCode
      ? await this.mfa.consumeRecoveryCode(
          user.id,
          user.email,
          input.code,
          user.profile?.displayName,
        )
      : await this.mfa.verifyTotpCode(user.id, user.email, input.code);

    if (!verified) {
      await this.prisma.authChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      await this.security.recordEvent({
        subjectUserId: user.id,
        eventType: 'MFA_VERIFICATION_FAILED',
        result: 'FAILURE',
        riskLevel: 'HIGH',
        ipMasked: meta.ipMasked,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid verification code.');
    }

    await this.challenges.consumeChallengeById(challenge.id);
    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    const metadata = challenge.metadataJson
      ? (JSON.parse(challenge.metadataJson) as { rememberMe?: boolean })
      : {};

    return this.finalizeLogin({
      user,
      roles,
      permissions,
      hasMfaEnabled: true,
      mfaVerified: true,
      rememberMe: Boolean(metadata.rememberMe),
      meta,
      isNewDevice: false,
      trustDevice: Boolean(input.trustDevice) && !isPrivilegedStaffRole(roles),
    });
  }

  async verifyDevice(
    input: { challengeId: string; otp: string; trustDevice?: boolean },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const verified = await this.challenges.verifyAndConsumeOtp({
      challengeId: input.challengeId,
      purpose: 'DEVICE_VERIFY',
      otp: input.otp,
    });
    if (!verified.userId) {
      throw new BadRequestException('Invalid device verification challenge.');
    }
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: verified.userId },
      include: { profile: true },
    });
    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    return this.finalizeLogin({
      user,
      roles,
      permissions,
      hasMfaEnabled: await this.mfa.hasEnabledMfa(user.id),
      mfaVerified: false,
      rememberMe: Boolean(verified.metadata.rememberMe),
      meta,
      isNewDevice: false,
      trustDevice: Boolean(input.trustDevice),
    });
  }

  async verifyPasskeyLogin(
    challengeId: string,
    response: Record<string, unknown>,
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const user = await this.passkeys.verifyAuthentication(challengeId, response);
    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    return this.finalizeLogin({
      user,
      roles,
      permissions,
      hasMfaEnabled: true,
      mfaVerified: true,
      rememberMe: false,
      meta,
      isNewDevice: false,
    });
  }

  async forgotPassword(email: string, meta: RequestMeta): Promise<{ message: string }> {
    const normalizedEmail = normalizeEmail(email);
    await this.enforceLimit(
      `pwd-reset:${normalizedEmail}`,
      3,
      3600,
      'Too many password reset requests. Please try again later.',
    );
    await this.enforceLimit(
      `pwd-reset:ip:${meta.ipMasked}`,
      10,
      3600,
      'Too many password reset requests.',
    );

    const user = await this.prisma.user.findUnique({
      where: { normalizedEmail },
      include: { profile: true },
    });

    if (user && user.accountStatus !== 'SUSPENDED') {
      const ttlSec = this.config.get('AUTH_RESET_LINK_TTL_SEC', { infer: true });
      const { challengeId, token, expiresAt } = await this.challenges.createTokenChallenge({
        userId: user.id,
        email: normalizedEmail,
        purpose: 'PASSWORD_RESET',
        ttlSec,
      });
      const resetUrl = `${this.frontendUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
      await this.mail.queueEmail({
        idempotencyKey: `pwd-reset:${challengeId}`,
        recipientEmail: user.email,
        templateKey: 'PASSWORD_RESET_REQUEST',
        data: {
          displayName: user.profile?.displayName,
          actionUrl: resetUrl,
          actionLabel: 'Reset password',
          expiresInMinutes: Math.round(ttlSec / 60),
        },
        expiresAt,
      });
      await this.security.recordEvent({
        subjectUserId: user.id,
        eventType: 'PASSWORD_RESET_REQUESTED',
        result: 'SUCCESS',
        ipMasked: meta.ipMasked,
      });
    }

    return {
      message: 'If an eligible account exists for this email, a reset link has been sent.',
    };
  }

  async resetPassword(token: string, newPassword: string, meta: RequestMeta) {
    const consumed = await this.challenges.verifyAndConsumeToken({
      purpose: 'PASSWORD_RESET',
      token,
    });
    if (!consumed.userId) {
      throw new BadRequestException('Invalid reset link.');
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: consumed.userId },
      include: { profile: true },
    });

    const policy = validatePasswordPolicy(newPassword, user.normalizedEmail);
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
          authenticationVersion: { increment: 1 },
          failedLoginCount: 0,
          lockedUntil: null,
        },
      }),
      this.prisma.authChallenge.updateMany({
        where: { userId: user.id, purpose: 'PASSWORD_RESET', consumedAt: null },
        data: { invalidatedAt: now },
      }),
    ]);

    await this.sessions.revokeAllSessions(user.id, undefined, 'password_reset');
    await this.sessions.revokeAllTrustedDevices(user.id);

    await this.security.recordEvent({
      subjectUserId: user.id,
      eventType: 'PASSWORD_RESET_COMPLETED',
      result: 'SUCCESS',
      ipMasked: meta.ipMasked,
    });

    await this.mail.queueEmail({
      idempotencyKey: `pwd-reset-confirm:${user.id}:${now.getTime()}`,
      recipientEmail: user.email,
      templateKey: 'PASSWORD_RESET_CONFIRM',
      data: { displayName: user.profile?.displayName, timestamp: now.toISOString() },
    });

    return { message: 'Password updated. Please sign in with your new password.' };
  }

  async changePassword(user: AuthUser, currentPassword: string, newPassword: string) {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!record.passwordHash || !(await verifyPassword(record.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    const policy = validatePasswordPolicy(newPassword, record.normalizedEmail);
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    const passwordHash = await hashPassword(newPassword);
    const now = new Date();

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        passwordChangedAt: now,
        authenticationVersion: { increment: 1 },
      },
    });
    await this.sessions.revokeAllSessions(user.id, undefined, 'password_changed');
    await this.sessions.revokeAllTrustedDevices(user.id);

    await this.security.recordEvent({
      actorUserId: user.id,
      subjectUserId: user.id,
      eventType: 'PASSWORD_CHANGED',
      result: 'SUCCESS',
    });

    await this.mail.queueEmail({
      idempotencyKey: `pwd-changed:${user.id}:${now.getTime()}`,
      recipientEmail: user.email,
      templateKey: 'PASSWORD_CHANGED',
      data: { displayName: user.displayName, timestamp: now.toISOString() },
    });

    return { message: 'Password changed successfully. Please sign in again.' };
  }

  async requestEmailChange(user: AuthUser, newEmail: string) {
    const normalized = normalizeEmail(newEmail);
    const exists = await this.prisma.user.findUnique({ where: { normalizedEmail: normalized } });
    if (exists) {
      throw new BadRequestException('This email address is already in use.');
    }

    const otp = await this.challenges.createOtpChallenge({
      userId: user.id,
      email: normalized,
      purpose: 'EMAIL_CHANGE',
      metadata: { newEmail: newEmail.trim() },
    });

    await this.mail.queueEmail({
      idempotencyKey: `email-change:${otp.challengeId}`,
      recipientEmail: newEmail.trim(),
      templateKey: 'EMAIL_CHANGE_REQUEST',
      data: { displayName: user.displayName, otp: otp.otp, expiresInMinutes: 5 },
      expiresAt: otp.expiresAt,
    });

    return { challengeId: otp.challengeId, message: 'Verification code sent to your new email.' };
  }

  async confirmEmailChange(user: AuthUser, challengeId: string, otp: string) {
    const verified = await this.challenges.verifyAndConsumeOtp({
      challengeId,
      purpose: 'EMAIL_CHANGE',
      otp,
    });
    if (verified.userId !== user.id || !verified.email) {
      throw new BadRequestException('Invalid email change challenge.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        email: String(verified.metadata.newEmail ?? verified.email),
        normalizedEmail: verified.email,
        emailVerifiedAt: new Date(),
      },
    });

    await this.security.recordEvent({
      actorUserId: user.id,
      subjectUserId: user.id,
      eventType: 'EMAIL_CHANGED',
      result: 'SUCCESS',
    });

    await this.mail.queueEmail({
      idempotencyKey: `email-changed:${challengeId}`,
      recipientEmail: verified.email,
      templateKey: 'EMAIL_CHANGED',
      data: { displayName: user.displayName, timestamp: new Date().toISOString() },
    });

    return { message: 'Email address updated successfully.' };
  }

  async inviteEmployee(actor: AuthUser, input: { email: string; permissionCodes?: string[] }) {
    const normalizedEmail = normalizeEmail(input.email);
    const token = generateSecureToken(32);
    const tokenHash = hmacDigest(token, this.refreshSecret);
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

    const invitation = await this.prisma.invitation.create({
      data: {
        email: input.email.trim(),
        normalizedEmail,
        roleCode: ROLE_CODES.EMPLOYEE,
        permissionCodes: input.permissionCodes ? JSON.stringify(input.permissionCodes) : null,
        tokenHash,
        invitedById: actor.id,
        expiresAt,
      },
    });

    const inviteUrl = `${this.frontendUrl}/auth/accept-invitation?token=${encodeURIComponent(token)}`;
    await this.mail.queueEmail({
      idempotencyKey: `invite:${invitation.id}`,
      recipientEmail: invitation.email,
      templateKey: 'EMPLOYEE_INVITATION',
      data: { actionUrl: inviteUrl, actionLabel: 'Accept invitation', expiresInMinutes: 2880 },
      expiresAt,
    });

    await this.security.recordEvent({
      actorUserId: actor.id,
      eventType: 'EMPLOYEE_INVITED',
      result: 'SUCCESS',
      metadata: { invitationId: invitation.id },
    });

    return { id: invitation.id, email: invitation.email, expiresAt };
  }

  async acceptInvitation(
    input: { token: string; displayName: string; password: string },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const tokenHash = hmacDigest(input.token, this.refreshSecret);
    const now = new Date();
    const invitation = await this.prisma.invitation.findUnique({ where: { tokenHash } });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= now
    ) {
      throw new BadRequestException('Invitation link is invalid or expired.');
    }

    const policy = validatePasswordPolicy(input.password, invitation.normalizedEmail);
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    await this.identity.ensureBaseRolesAndPermissions();
    const employeeRole = await this.prisma.role.findUniqueOrThrow({
      where: { code: ROLE_CODES.EMPLOYEE },
    });
    const passwordHash = await hashPassword(input.password);

    const user = await this.prisma.$transaction(async (tx) => {
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: now } });
      return tx.user.upsert({
        where: { normalizedEmail: invitation.normalizedEmail },
        create: {
          email: invitation.email,
          normalizedEmail: invitation.normalizedEmail,
          passwordHash,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: now,
          profile: { create: { displayName: input.displayName.trim() } },
          roles: { create: { roleId: employeeRole.id, assignedById: invitation.invitedById } },
        },
        update: {
          passwordHash,
          accountStatus: 'ACTIVE',
          emailVerifiedAt: now,
        },
        include: { profile: true },
      });
    });

    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    const tokens = await this.sessions.createSession({
      userId: user.id,
      roles,
      authenticationVersion: user.authenticationVersion,
      mfaVerified: false,
      rememberMe: false,
      meta,
    });

    await this.security.recordEvent({
      subjectUserId: user.id,
      eventType: 'EMPLOYEE_ACTIVATED',
      result: 'SUCCESS',
      ipMasked: meta.ipMasked,
    });

    return {
      nextStep: 'MFA_SETUP_REQUIRED',
      redirectTo: '/auth/setup-2fa',
      user: this.toUserSummary({
        id: user.id,
        email: user.email,
        displayName: user.profile?.displayName ?? input.displayName.trim(),
        roles,
        permissions,
        hasMfaEnabled: false,
        mfaVerified: false,
      }),
      tokens,
    };
  }

  async completeOwnerActivation(
    input: { token: string; displayName: string; password: string },
    meta: RequestMeta,
  ): Promise<AuthResponse> {
    const consumed = await this.challenges.verifyAndConsumeToken({
      purpose: 'OWNER_ACTIVATION',
      token: input.token,
    });
    if (!consumed.userId) {
      throw new BadRequestException('Owner activation link is invalid or expired.');
    }

    const existing = await this.prisma.user.findUniqueOrThrow({ where: { id: consumed.userId } });
    const policy = validatePasswordPolicy(input.password, existing.normalizedEmail);
    if (!policy.valid) {
      throw new BadRequestException(policy.reason);
    }

    const passwordHash = await hashPassword(input.password);
    const now = new Date();
    const user = await this.prisma.user.update({
      where: { id: existing.id },
      data: {
        passwordHash,
        accountStatus: 'ACTIVE',
        emailVerifiedAt: now,
        profile: {
          upsert: {
            create: { displayName: input.displayName.trim() },
            update: { displayName: input.displayName.trim() },
          },
        },
      },
      include: { profile: true },
    });

    const { roles, permissions } = await this.identity.getUserAccess(user.id);
    const tokens = await this.sessions.createSession({
      userId: user.id,
      roles,
      authenticationVersion: user.authenticationVersion,
      mfaVerified: false,
      rememberMe: false,
      meta,
    });

    return {
      nextStep: 'MFA_SETUP_REQUIRED',
      redirectTo: '/auth/setup-2fa',
      user: this.toUserSummary({
        id: user.id,
        email: user.email,
        displayName: user.profile?.displayName ?? input.displayName.trim(),
        roles,
        permissions,
        hasMfaEnabled: false,
        mfaVerified: false,
      }),
      tokens,
    };
  }

  async reauthenticate(user: AuthUser, password: string) {
    const record = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!record.passwordHash || !(await verifyPassword(record.passwordHash, password))) {
      throw new UnauthorizedException('Password verification failed.');
    }
    await this.prisma.session.update({
      where: { id: user.sessionId },
      data: { lastAuthAt: new Date() },
    });
    return { reauthenticated: true };
  }

  async revokeInvitation(actor: AuthUser, invitationId: string) {
    const updated = await this.prisma.invitation.updateMany({
      where: { id: invitationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (updated.count === 0) {
      throw new NotFoundException('Invitation not found.');
    }
    await this.security.recordEvent({
      actorUserId: actor.id,
      eventType: 'EMPLOYEE_INVITATION_REVOKED',
      result: 'SUCCESS',
      metadata: { invitationId },
    });
    return { revoked: true };
  }

  async getLoginHistory(userId: string, take = 25) {
    return this.prisma.securityEvent.findMany({
      where: {
        subjectUserId: userId,
        eventType: {
          in: [
            'LOGIN_SUCCEEDED',
            'FIRST_LOGIN_SUCCEEDED',
            'LOGIN_FAILED',
            'MFA_VERIFICATION_FAILED',
            'ACCOUNT_TEMPORARILY_LOCKED',
            'REFRESH_TOKEN_REUSE_DETECTED',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, take)),
      select: {
        id: true,
        eventType: true,
        result: true,
        riskLevel: true,
        ipMasked: true,
        userAgent: true,
        createdAt: true,
      },
    });
  }

  async getSecurityEvents(userId: string, take = 30) {
    return this.prisma.securityEvent.findMany({
      where: { subjectUserId: userId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, take)),
      select: {
        id: true,
        eventType: true,
        result: true,
        riskLevel: true,
        ipMasked: true,
        createdAt: true,
      },
    });
  }

  /**
   * Deterministic BITSPARK NEXUS AI security guidance foundation.
   * Never exposes secrets, tokens, hashes, or unauthorized data.
   */
  getSecurityGuidance(user: AuthUser, question: string) {
    const q = question.toLowerCase();
    if (q.includes('forgot') || q.includes('reset') || q.includes('password')) {
      return {
        provider: 'bitspark-nexus-deterministic',
        topic: 'password_recovery',
        answer:
          'Use the Forgot Password flow at /auth/forgot-password to request a single-use 15-minute reset link, or update your password under /account/security if you are already signed in.',
        suggestedRoute: '/auth/forgot-password',
      };
    }
    if (q.includes('2fa') || q.includes('mfa') || q.includes('authenticator')) {
      return {
        provider: 'bitspark-nexus-deterministic',
        topic: 'mfa_setup',
        answer: user.hasMfaEnabled
          ? 'Two-factor authentication is already enabled on your account. You can manage recovery codes inside Account Security.'
          : 'Enable an authenticator app (Google Authenticator or Microsoft Authenticator) at /auth/setup-2fa to protect your account and receive 10 single-use recovery codes.',
        suggestedRoute: user.hasMfaEnabled ? '/account/security' : '/auth/setup-2fa',
      };
    }
    if (q.includes('passkey')) {
      return {
        provider: 'bitspark-nexus-deterministic',
        topic: 'passkeys',
        answer:
          'Register or manage hardware/device passkeys in Account Security (/account/security). Passkeys provide phishing-resistant sign-in without storing biometrics on our servers.',
        suggestedRoute: '/account/security',
      };
    }
    if (q.includes('device') || q.includes('session') || q.includes('logout')) {
      return {
        provider: 'bitspark-nexus-deterministic',
        topic: 'sessions',
        answer:
          'Review active devices and remotely revoke any unrecognized session at /account/security/sessions.',
        suggestedRoute: '/account/security/sessions',
      };
    }
    if (q.includes('lock') || q.includes('suspicious') || q.includes('history')) {
      return {
        provider: 'bitspark-nexus-deterministic',
        topic: 'login_history',
        answer:
          'Accounts temporarily lock after 5 failed sign-in attempts within 15 minutes. Inspect recent attempts and risk levels at /account/security/login-history.',
        suggestedRoute: '/account/security/login-history',
      };
    }
    return {
      provider: 'bitspark-nexus-deterministic',
      topic: 'general',
      answer:
        'You can manage your password, two-factor authentication, passkeys, active sessions, and login history from Account Security.',
      suggestedRoute: '/account/security',
    };
  }
}
