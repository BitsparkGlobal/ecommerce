import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as OTPAuth from 'otpauth';
import * as QRCode from 'qrcode';
import {
  decryptString,
  encryptString,
  generateRecoveryCodes,
  hmacDigest,
  timingSafeEqualHex,
} from '../../../common/utils/crypto.util';
import type { AppEnv } from '../../../config/env.schema';
import { PrismaService } from '../../../database/prisma.service';
import { isPrivilegedStaffRole } from '../../identity/identity.service';
import { MailService } from '../../mail/mail.service';
import { SecurityService } from '../../security/security.service';

@Injectable()
export class MfaService {
  private readonly encryptionKey: string;
  private readonly hmacSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly mail: MailService,
    private readonly security: SecurityService,
  ) {
    this.encryptionKey =
      this.config.get('AUTH_ENCRYPTION_KEY', { infer: true }) ??
      'dev-only-insecure-encryption-key-change-me';
    this.hmacSecret =
      this.config.get('OTP_HMAC_SECRET', { infer: true }) ??
      'dev-only-insecure-otp-hmac-secret-change-me';
  }

  private createTotp(secretBase32: string, label: string): OTPAuth.TOTP {
    return new OTPAuth.TOTP({
      issuer: 'Bitspark Global',
      label,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secretBase32),
    });
  }

  async beginTotpSetup(userId: string, email: string) {
    const secret = new OTPAuth.Secret({ size: 20 });
    const base32 = secret.base32;
    const totp = this.createTotp(base32, email);
    const otpauthUrl = totp.toString();
    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 240,
    });

    await this.prisma.mfaCredential.upsert({
      where: { userId_type: { userId, type: 'TOTP' } },
      create: {
        userId,
        type: 'TOTP',
        secretEncrypted: encryptString(base32, this.encryptionKey),
        enabledAt: null,
      },
      update: {
        secretEncrypted: encryptString(base32, this.encryptionKey),
        lastUsedStep: null,
        enabledAt: null,
      },
    });

    return { manualKey: base32, otpauthUrl, qrCodeDataUrl };
  }

  async confirmTotpSetup(userId: string, email: string, code: string, displayName?: string) {
    const cred = await this.prisma.mfaCredential.findUnique({
      where: { userId_type: { userId, type: 'TOTP' } },
    });
    if (!cred) {
      throw new BadRequestException('MFA setup has not been started.');
    }

    const base32 = decryptString(cred.secretEncrypted, this.encryptionKey);
    const totp = this.createTotp(base32, email);
    const delta = totp.validate({ token: code.trim(), window: 1 });
    if (delta === null) {
      throw new BadRequestException('Invalid authenticator verification code.');
    }

    const step = Math.floor(Date.now() / 30000) + delta;
    await this.prisma.mfaCredential.update({
      where: { id: cred.id },
      data: { enabledAt: new Date(), lastUsedStep: step },
    });

    const recoveryCodes = await this.issueRecoveryCodes(userId);

    await this.security.recordEvent({
      actorUserId: userId,
      subjectUserId: userId,
      eventType: 'MFA_ENABLED',
      result: 'SUCCESS',
    });

    await this.mail.queueEmail({
      idempotencyKey: `mfa-enabled:${userId}:${Date.now()}`,
      recipientEmail: email,
      templateKey: 'MFA_ENABLED',
      data: { displayName, timestamp: new Date().toISOString() },
    });

    return { recoveryCodes };
  }

  async verifyTotpCode(userId: string, email: string, code: string): Promise<boolean> {
    const cred = await this.prisma.mfaCredential.findUnique({
      where: { userId_type: { userId, type: 'TOTP' } },
    });
    if (!cred || !cred.enabledAt) {
      return false;
    }

    const base32 = decryptString(cred.secretEncrypted, this.encryptionKey);
    const totp = this.createTotp(base32, email);
    const delta = totp.validate({ token: code.trim(), window: 1 });
    if (delta === null) {
      return false;
    }

    const step = Math.floor(Date.now() / 30000) + delta;
    // Reject TOTP code replay within the accepted time step.
    if (cred.lastUsedStep !== null && step <= cred.lastUsedStep) {
      return false;
    }

    await this.prisma.mfaCredential.update({
      where: { id: cred.id },
      data: { lastUsedStep: step },
    });
    return true;
  }

  async disableTotp(userId: string, email: string, roles: string[], displayName?: string) {
    if (isPrivilegedStaffRole(roles)) {
      throw new ForbiddenException(
        'Two-factor authentication is mandatory for staff accounts and cannot be disabled.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.mfaCredential.deleteMany({ where: { userId, type: 'TOTP' } }),
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
    ]);

    await this.security.recordEvent({
      actorUserId: userId,
      subjectUserId: userId,
      eventType: 'MFA_DISABLED',
      result: 'SUCCESS',
      riskLevel: 'MEDIUM',
    });

    await this.mail.queueEmail({
      idempotencyKey: `mfa-disabled:${userId}:${Date.now()}`,
      recipientEmail: email,
      templateKey: 'MFA_DISABLED',
      data: { displayName, timestamp: new Date().toISOString() },
    });
  }

  async hasEnabledMfa(userId: string): Promise<boolean> {
    const count = await this.prisma.mfaCredential.count({
      where: { userId, enabledAt: { not: null } },
    });
    if (count > 0) return true;
    const passkeys = await this.prisma.passkeyCredential.count({ where: { userId } });
    return passkeys > 0;
  }

  async issueRecoveryCodes(userId: string): Promise<string[]> {
    const codes = generateRecoveryCodes(10);
    await this.prisma.$transaction([
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((code) => ({
          userId,
          codeHash: hmacDigest(code.replace(/-/g, '').toUpperCase(), this.hmacSecret),
        })),
      }),
    ]);
    return codes;
  }

  async regenerateRecoveryCodes(userId: string, email: string, displayName?: string) {
    const codes = await this.issueRecoveryCodes(userId);
    await this.security.recordEvent({
      actorUserId: userId,
      subjectUserId: userId,
      eventType: 'RECOVERY_CODES_REGENERATED',
      result: 'SUCCESS',
    });
    await this.mail.queueEmail({
      idempotencyKey: `recovery-regen:${userId}:${Date.now()}`,
      recipientEmail: email,
      templateKey: 'RECOVERY_CODES_REGENERATED',
      data: { displayName, timestamp: new Date().toISOString() },
    });
    return { recoveryCodes: codes };
  }

  async consumeRecoveryCode(userId: string, email: string, code: string, displayName?: string) {
    const normalized = code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const candidateHash = hmacDigest(normalized, this.hmacSecret);

    const unused = await this.prisma.recoveryCode.findMany({
      where: { userId, consumedAt: null },
    });

    const match = unused.find((item) => timingSafeEqualHex(item.codeHash, candidateHash));
    if (!match) {
      return false;
    }

    const updated = await this.prisma.recoveryCode.updateMany({
      where: { id: match.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (updated.count === 0) {
      return false;
    }

    await this.security.recordEvent({
      actorUserId: userId,
      subjectUserId: userId,
      eventType: 'RECOVERY_CODE_CONSUMED',
      result: 'WARNING',
      riskLevel: 'MEDIUM',
    });
    await this.mail.queueEmail({
      idempotencyKey: `recovery-used:${match.id}`,
      recipientEmail: email,
      templateKey: 'RECOVERY_CODE_USED',
      data: { displayName, timestamp: new Date().toISOString() },
    });
    return true;
  }
}
