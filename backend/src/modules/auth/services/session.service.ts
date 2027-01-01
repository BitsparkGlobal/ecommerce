import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import * as jwt from 'jsonwebtoken';
import { generateSecureToken, hmacDigest } from '../../../common/utils/crypto.util';
import type { AppEnv } from '../../../config/env.schema';
import { PrismaService } from '../../../database/prisma.service';
import {
  IdentityService,
  isPrivilegedStaffRole,
  resolveDashboardRoute,
} from '../../identity/identity.service';
import { MailService } from '../../mail/mail.service';
import { SecurityService } from '../../security/security.service';
import type { AccessTokenPayload, AuthUser, RequestMeta } from '../auth.types';

export interface IssuedSessionTokens {
  accessToken: string;
  accessExpiresInSec: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  sessionId: string;
}

@Injectable()
export class SessionService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly identity: IdentityService,
    private readonly security: SecurityService,
    private readonly mail: MailService,
  ) {
    this.accessSecret =
      this.config.get('JWT_ACCESS_SECRET', { infer: true }) ??
      'dev-only-insecure-jwt-access-secret-change-me';
    this.refreshSecret =
      this.config.get('REFRESH_TOKEN_SECRET', { infer: true }) ??
      'dev-only-insecure-refresh-secret-change-me';
    this.issuer = this.config.get('JWT_ISSUER', { infer: true });
    this.audience = this.config.get('JWT_AUDIENCE', { infer: true });
  }

  private signAccessToken(payload: AccessTokenPayload, ttlSec: number): string {
    return jwt.sign(payload, this.accessSecret, {
      algorithm: 'HS256',
      issuer: this.issuer,
      audience: this.audience,
      expiresIn: ttlSec,
    });
  }

  private getSessionDurations(roles: readonly string[], rememberMe: boolean) {
    const isStaff = isPrivilegedStaffRole(roles);
    if (isStaff) {
      return {
        accessTtlSec: this.config.get('AUTH_STAFF_ACCESS_TTL_SEC', { infer: true }),
        sessionTtlSec: this.config.get('AUTH_STAFF_ABS_TTL_SEC', { infer: true }),
        isRemembered: false, // Never allow persistent privileged Remember Me
      };
    }
    return {
      accessTtlSec: this.config.get('AUTH_SHOPPER_ACCESS_TTL_SEC', { infer: true }),
      sessionTtlSec: rememberMe
        ? this.config.get('AUTH_REMEMBER_ME_TTL_SEC', { infer: true })
        : this.config.get('AUTH_SESSION_TTL_SEC', { infer: true }),
      isRemembered: rememberMe,
    };
  }

  async createSession(params: {
    userId: string;
    roles: string[];
    authenticationVersion: number;
    mfaVerified: boolean;
    rememberMe: boolean;
    meta: RequestMeta;
  }): Promise<IssuedSessionTokens> {
    const { accessTtlSec, sessionTtlSec, isRemembered } = this.getSessionDurations(
      params.roles,
      params.rememberMe,
    );
    const now = new Date();
    const expiresAt = new Date(now.getTime() + sessionTtlSec * 1000);
    const tokenFamily = randomUUID();
    const rawRefreshToken = generateSecureToken(48);
    const tokenHash = hmacDigest(rawRefreshToken, this.refreshSecret);

    const session = await this.prisma.session.create({
      data: {
        userId: params.userId,
        tokenFamily,
        deviceName: params.meta.deviceName,
        browser: params.meta.browser,
        os: params.meta.os,
        deviceType: params.meta.deviceType,
        ipMasked: params.meta.ipMasked,
        userAgent: params.meta.userAgent.slice(0, 255),
        isRemembered,
        mfaVerifiedAt: params.mfaVerified ? now : null,
        lastAuthAt: now,
        lastActivityAt: now,
        expiresAt,
        refreshTokens: {
          create: {
            tokenFamily,
            tokenHash,
            expiresAt,
          },
        },
      },
    });

    const accessToken = this.signAccessToken(
      {
        sub: params.userId,
        sid: session.id,
        jti: randomUUID(),
        ver: params.authenticationVersion,
        mfa: params.mfaVerified,
      },
      accessTtlSec,
    );

    return {
      accessToken,
      accessExpiresInSec: accessTtlSec,
      refreshToken: rawRefreshToken,
      refreshExpiresAt: expiresAt,
      sessionId: session.id,
    };
  }

  async validateAccessToken(token: string): Promise<AuthUser> {
    let decoded: AccessTokenPayload;
    try {
      decoded = jwt.verify(token, this.accessSecret, {
        algorithms: ['HS256'],
        issuer: this.issuer,
        audience: this.audience,
      }) as AccessTokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token.');
    }

    const session = await this.prisma.session.findUnique({
      where: { id: decoded.sid },
      include: {
        user: {
          include: {
            profile: true,
            mfaCredentials: { where: { enabledAt: { not: null } } },
          },
        },
      },
    });

    const now = new Date();
    if (
      !session ||
      session.userId !== decoded.sub ||
      session.revokedAt ||
      session.expiresAt <= now
    ) {
      throw new UnauthorizedException('Session has expired or been revoked.');
    }

    if (session.user.accountStatus === 'SUSPENDED') {
      throw new UnauthorizedException('Account is suspended.');
    }

    if (session.user.authenticationVersion !== decoded.ver) {
      throw new UnauthorizedException('Session credentials are no longer valid.');
    }

    const { roles, permissions } = await this.identity.getUserAccess(session.userId);
    const isStaff = isPrivilegedStaffRole(roles);

    if (isStaff) {
      const idleSec = roles.includes('OWNER')
        ? this.config.get('AUTH_STAFF_IDLE_TTL_SEC', { infer: true })
        : this.config.get('AUTH_EMPLOYEE_IDLE_TTL_SEC', { infer: true });
      if (now.getTime() - session.lastActivityAt.getTime() > idleSec * 1000) {
        await this.revokeSession(session.id, session.userId, 'idle_timeout');
        throw new UnauthorizedException('Session timed out due to inactivity.');
      }
    }

    void this.prisma.session
      .update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      })
      .catch(() => undefined);

    return {
      id: session.user.id,
      email: session.user.email,
      displayName: session.user.profile?.displayName ?? session.user.email.split('@')[0] ?? 'User',
      roles,
      permissions,
      sessionId: session.id,
      mfaVerified: Boolean(session.mfaVerifiedAt),
      hasMfaEnabled: session.user.mfaCredentials.length > 0,
      lastAuthAt: session.lastAuthAt,
      dashboardRoute: resolveDashboardRoute(roles),
      accountStatus: session.user.accountStatus,
    };
  }

  async rotateRefreshToken(rawToken: string, meta: RequestMeta): Promise<IssuedSessionTokens> {
    const tokenHash = hmacDigest(rawToken, this.refreshSecret);
    const now = new Date();

    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        session: {
          include: { user: { include: { profile: true } } },
        },
      },
    });

    if (!existing || existing.expiresAt <= now) {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    // Confirmed refresh token reuse -> revoke entire token family immediately!
    if (existing.consumedAt || existing.revokedAt) {
      await this.prisma.$transaction([
        this.prisma.refreshToken.updateMany({
          where: { tokenFamily: existing.tokenFamily, revokedAt: null },
          data: { revokedAt: now },
        }),
        this.prisma.session.updateMany({
          where: { tokenFamily: existing.tokenFamily, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'refresh_token_reuse' },
        }),
      ]);

      await this.security.recordEvent({
        subjectUserId: existing.session.userId,
        sessionId: existing.sessionId,
        eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
        result: 'BLOCKED',
        riskLevel: 'CRITICAL',
        ipMasked: meta.ipMasked,
        userAgent: meta.userAgent,
        correlationId: meta.correlationId,
      });

      await this.mail.queueEmail({
        idempotencyKey: `reuse:${existing.tokenFamily}`,
        recipientEmail: existing.session.user.email,
        templateKey: 'SUSPICIOUS_SESSION_REVOKED',
        data: {
          displayName: existing.session.user.profile?.displayName,
          reason: 'refresh token reuse detected',
          timestamp: now.toISOString(),
          ipMasked: meta.ipMasked,
        },
      });

      throw new UnauthorizedException('Session revoked due to suspicious token reuse.');
    }

    if (existing.session.revokedAt || existing.session.expiresAt <= now) {
      throw new UnauthorizedException('Session is no longer active.');
    }

    if (existing.session.user.accountStatus === 'SUSPENDED') {
      throw new UnauthorizedException('Account is suspended.');
    }

    const { roles } = await this.identity.getUserAccess(existing.session.userId);
    const { accessTtlSec } = this.getSessionDurations(roles, existing.session.isRemembered);

    const newRawRefresh = generateSecureToken(48);
    const newHash = hmacDigest(newRawRefresh, this.refreshSecret);

    const rotated = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshToken.updateMany({
        where: { id: existing.id, consumedAt: null, revokedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) {
        return false;
      }

      await tx.refreshToken.create({
        data: {
          sessionId: existing.sessionId,
          tokenFamily: existing.tokenFamily,
          tokenHash: newHash,
          expiresAt: existing.session.expiresAt,
        },
      });

      await tx.session.update({
        where: { id: existing.sessionId },
        data: { lastActivityAt: now },
      });
      return true;
    });

    if (!rotated) {
      throw new UnauthorizedException('Refresh token was already consumed.');
    }

    const accessToken = this.signAccessToken(
      {
        sub: existing.session.userId,
        sid: existing.sessionId,
        jti: randomUUID(),
        ver: existing.session.user.authenticationVersion,
        mfa: Boolean(existing.session.mfaVerifiedAt),
      },
      accessTtlSec,
    );

    return {
      accessToken,
      accessExpiresInSec: accessTtlSec,
      refreshToken: newRawRefresh,
      refreshExpiresAt: existing.session.expiresAt,
      sessionId: existing.sessionId,
    };
  }

  async revokeSession(sessionId: string, userId: string, reason: string): Promise<boolean> {
    const now = new Date();
    const res = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.session.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: reason },
      });
      if (updated.count > 0) {
        await tx.refreshToken.updateMany({
          where: { sessionId, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      return updated.count;
    });
    return res > 0;
  }

  async revokeAllSessions(userId: string, exceptSessionId?: string, reason = 'logout_all') {
    const now = new Date();
    const whereSession = exceptSessionId
      ? { userId, revokedAt: null, id: { not: exceptSessionId } }
      : { userId, revokedAt: null };

    await this.prisma.$transaction(async (tx) => {
      const sessions = await tx.session.findMany({ where: whereSession, select: { id: true } });
      const ids = sessions.map((s) => s.id);
      if (ids.length === 0) return;

      await tx.session.updateMany({
        where: { id: { in: ids } },
        data: { revokedAt: now, revokedReason: reason },
      });
      await tx.refreshToken.updateMany({
        where: { sessionId: { in: ids }, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }

  async listActiveSessions(userId: string, currentSessionId: string) {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastActivityAt: 'desc' },
      select: {
        id: true,
        deviceName: true,
        browser: true,
        os: true,
        deviceType: true,
        ipMasked: true,
        isRemembered: true,
        mfaVerifiedAt: true,
        lastActivityAt: true,
        createdAt: true,
        expiresAt: true,
      },
    });
    return rows.map((row) => ({ ...row, isCurrent: row.id === currentSessionId }));
  }

  async createTrustedDevice(userId: string, meta: RequestMeta): Promise<string> {
    const ttlSec = this.config.get('AUTH_TRUSTED_DEVICE_TTL_SEC', { infer: true });
    const rawToken = generateSecureToken(32);
    await this.prisma.trustedDevice.create({
      data: {
        userId,
        tokenHash: hmacDigest(rawToken, this.refreshSecret),
        deviceName: meta.deviceName,
        browser: meta.browser,
        os: meta.os,
        expiresAt: new Date(Date.now() + ttlSec * 1000),
      },
    });
    return rawToken;
  }

  async isTrustedDevice(userId: string, rawToken?: string): Promise<boolean> {
    if (!rawToken) return false;
    const hash = hmacDigest(rawToken, this.refreshSecret);
    const device = await this.prisma.trustedDevice.findFirst({
      where: { userId, tokenHash: hash, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!device) return false;
    void this.prisma.trustedDevice
      .update({ where: { id: device.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return true;
  }

  async listTrustedDevices(userId: string) {
    return this.prisma.trustedDevice.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        deviceName: true,
        browser: true,
        os: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }

  async revokeTrustedDevice(userId: string, deviceId: string): Promise<boolean> {
    const res = await this.prisma.trustedDevice.updateMany({
      where: { id: deviceId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return res.count > 0;
  }

  async revokeAllTrustedDevices(userId: string): Promise<void> {
    await this.prisma.trustedDevice.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
