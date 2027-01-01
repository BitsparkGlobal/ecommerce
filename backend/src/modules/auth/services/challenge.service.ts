import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateOtp,
  generateSecureToken,
  hmacDigest,
  timingSafeEqualHex,
} from '../../../common/utils/crypto.util';
import type { AppEnv } from '../../../config/env.schema';
import { PrismaService } from '../../../database/prisma.service';
import type { ChallengePurpose } from '../../../generated/prisma/client';

@Injectable()
export class ChallengeService {
  private readonly otpSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {
    this.otpSecret =
      this.config.get('OTP_HMAC_SECRET', { infer: true }) ??
      'dev-only-insecure-otp-hmac-secret-change-me';
  }

  async createOtpChallenge(params: {
    userId?: string;
    email?: string;
    purpose: ChallengePurpose;
    metadata?: Record<string, unknown>;
    ttlSec?: number;
  }): Promise<{ challengeId: string; otp: string; expiresAt: Date }> {
    const ttlSec: number = params.ttlSec ?? this.config.get('AUTH_OTP_TTL_SEC', { infer: true });
    const maxAttempts = this.config.get('AUTH_OTP_MAX_ATTEMPTS', { infer: true });
    const otp = generateOtp(6);
    const expiresAt = new Date(Date.now() + ttlSec * 1000);

    // Invalidate any prior active challenge for the same user/purpose.
    if (params.userId) {
      await this.prisma.authChallenge.updateMany({
        where: {
          userId: params.userId,
          purpose: params.purpose,
          consumedAt: null,
          invalidatedAt: null,
        },
        data: { invalidatedAt: new Date() },
      });
    }

    const challenge = await this.prisma.authChallenge.create({
      data: {
        userId: params.userId,
        email: params.email,
        purpose: params.purpose,
        secretHash: hmacDigest(`${params.purpose}:${params.email ?? ''}:${otp}`, this.otpSecret),
        maxAttempts,
        metadataJson: params.metadata ? JSON.stringify(params.metadata) : undefined,
        expiresAt,
      },
    });

    return { challengeId: challenge.id, otp, expiresAt };
  }

  async verifyAndConsumeOtp(params: {
    challengeId: string;
    purpose: ChallengePurpose;
    otp: string;
  }): Promise<{ userId: string | null; email: string | null; metadata: Record<string, unknown> }> {
    const now = new Date();
    const challenge = await this.prisma.authChallenge.findUnique({
      where: { id: params.challengeId },
    });

    if (
      !challenge ||
      challenge.purpose !== params.purpose ||
      challenge.consumedAt ||
      challenge.invalidatedAt ||
      challenge.expiresAt <= now
    ) {
      throw new BadRequestException('Verification code is invalid or expired.');
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      throw new BadRequestException('Maximum verification attempts exceeded. Request a new code.');
    }

    const expected = hmacDigest(
      `${params.purpose}:${challenge.email ?? ''}:${params.otp.trim()}`,
      this.otpSecret,
    );

    if (!timingSafeEqualHex(expected, challenge.secretHash)) {
      await this.prisma.authChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Incorrect verification code.');
    }

    const consumed = await this.prisma.authChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, invalidatedAt: null },
      data: { consumedAt: now },
    });

    if (consumed.count === 0) {
      throw new BadRequestException('Verification code has already been used.');
    }

    const metadata = challenge.metadataJson
      ? (JSON.parse(challenge.metadataJson) as Record<string, unknown>)
      : {};
    return { userId: challenge.userId, email: challenge.email, metadata };
  }

  async createTokenChallenge(params: {
    userId?: string;
    email?: string;
    purpose: ChallengePurpose;
    ttlSec: number;
    metadata?: Record<string, unknown>;
  }): Promise<{ challengeId: string; token: string; expiresAt: Date }> {
    const token = generateSecureToken(32);
    const expiresAt = new Date(Date.now() + params.ttlSec * 1000);

    const challenge = await this.prisma.authChallenge.create({
      data: {
        userId: params.userId,
        email: params.email,
        purpose: params.purpose,
        secretHash: hmacDigest(`${params.purpose}:${token}`, this.otpSecret),
        maxAttempts: 5,
        metadataJson: params.metadata ? JSON.stringify(params.metadata) : undefined,
        expiresAt,
      },
    });

    return { challengeId: challenge.id, token, expiresAt };
  }

  async verifyAndConsumeToken(params: {
    purpose: ChallengePurpose;
    token: string;
  }): Promise<{ userId: string | null; email: string | null; metadata: Record<string, unknown> }> {
    const now = new Date();
    const secretHash = hmacDigest(`${params.purpose}:${params.token}`, this.otpSecret);

    const challenge = await this.prisma.authChallenge.findFirst({
      where: {
        purpose: params.purpose,
        secretHash,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
    });

    if (!challenge) {
      throw new BadRequestException('Link is invalid or has expired.');
    }

    const consumed = await this.prisma.authChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: now },
    });

    if (consumed.count === 0) {
      throw new BadRequestException('Link has already been used.');
    }

    const metadata = challenge.metadataJson
      ? (JSON.parse(challenge.metadataJson) as Record<string, unknown>)
      : {};
    return { userId: challenge.userId, email: challenge.email, metadata };
  }

  async createSimpleChallenge(params: {
    userId?: string;
    email?: string;
    purpose: ChallengePurpose;
    ttlSec?: number;
    metadata?: Record<string, unknown>;
    secretValue?: string;
  }): Promise<{ challengeId: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + (params.ttlSec ?? 300) * 1000);
    const challenge = await this.prisma.authChallenge.create({
      data: {
        userId: params.userId,
        email: params.email,
        purpose: params.purpose,
        secretHash: hmacDigest(params.secretValue ?? generateSecureToken(16), this.otpSecret),
        maxAttempts: 5,
        metadataJson: params.metadata ? JSON.stringify(params.metadata) : undefined,
        expiresAt,
      },
    });
    return { challengeId: challenge.id, expiresAt };
  }

  async getActiveChallenge(challengeId: string, purpose: ChallengePurpose) {
    const now = new Date();
    const challenge = await this.prisma.authChallenge.findUnique({ where: { id: challengeId } });
    if (
      !challenge ||
      challenge.purpose !== purpose ||
      challenge.consumedAt ||
      challenge.invalidatedAt ||
      challenge.expiresAt <= now
    ) {
      throw new BadRequestException('Challenge is invalid or expired.');
    }
    return challenge;
  }

  async consumeChallengeById(challengeId: string): Promise<boolean> {
    const res = await this.prisma.authChallenge.updateMany({
      where: { id: challengeId, consumedAt: null, invalidatedAt: null },
      data: { consumedAt: new Date() },
    });
    return res.count > 0;
  }
}
