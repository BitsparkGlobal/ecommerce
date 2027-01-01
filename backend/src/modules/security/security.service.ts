import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import type { AppEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import type { RiskLevel, SecurityEventResult } from '../../generated/prisma/client';
import { redactSensitive } from '../../common/utils/redact.util';

export interface SecurityEventInput {
  actorUserId?: string;
  subjectUserId?: string;
  sessionId?: string;
  eventType: string;
  result?: SecurityEventResult;
  riskLevel?: RiskLevel;
  ipMasked?: string;
  userAgent?: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfterSec: number;
}

export interface LoginRiskEvaluation {
  level: RiskLevel;
  reasons: string[];
  requireDeviceVerification: boolean;
}

@Injectable()
export class SecurityService implements OnModuleDestroy {
  private readonly logger = new Logger(SecurityService.name);
  private readonly redis: Redis | null = null;
  private redisAvailable = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {
    const enabled = this.config.get('REDIS_ENABLED', { infer: true });
    const url = this.config.get('REDIS_URL', { infer: true });

    if (enabled && url) {
      this.redis = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 3000,
      });
      this.redis.on('ready', () => {
        this.redisAvailable = true;
        this.logger.log(JSON.stringify({ event: 'redis_connected' }));
      });
      this.redis.on('error', () => {
        this.redisAvailable = false;
      });
      this.redis.on('close', () => {
        this.redisAvailable = false;
      });
      void this.redis.connect().catch(() => {
        this.redisAvailable = false;
        this.logger.warn(
          JSON.stringify({
            event: 'redis_unavailable',
            fallback: 'mysql_atomic',
          }),
        );
      });
    }
  }

  isRedisConnected(): boolean {
    return this.redisAvailable;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.quit();
      } catch {
        this.redis.disconnect();
      }
    }
  }

  async recordEvent(input: SecurityEventInput): Promise<void> {
    try {
      const sanitized = input.metadata ? redactSensitive(input.metadata) : undefined;
      await this.prisma.securityEvent.create({
        data: {
          actorUserId: input.actorUserId,
          subjectUserId: input.subjectUserId,
          sessionId: input.sessionId,
          eventType: input.eventType,
          result: input.result ?? 'SUCCESS',
          riskLevel: input.riskLevel ?? 'LOW',
          ipMasked: input.ipMasked,
          userAgent: input.userAgent?.slice(0, 255),
          correlationId: input.correlationId,
          metadataJson: sanitized ? JSON.stringify(sanitized) : undefined,
        },
      });
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'security_event_write_failed',
          eventType: input.eventType,
          error: error instanceof Error ? error.message : 'Unknown error',
        }),
      );
    }
  }

  async checkRateLimit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
    const safeKey = key.slice(0, 191);

    if (this.redis && this.redisAvailable) {
      try {
        const redisKey = `rl:${safeKey}`;
        const count = await this.redis.incr(redisKey);
        if (count === 1) {
          await this.redis.expire(redisKey, windowSec);
        }
        const ttl = await this.redis.ttl(redisKey);
        const retryAfterSec = ttl > 0 ? ttl : windowSec;
        return {
          allowed: count <= limit,
          count,
          remaining: Math.max(0, limit - count),
          retryAfterSec,
        };
      } catch {
        this.redisAvailable = false;
      }
    }

    // Atomic MySQL fallback guarantees rate limiting persists without Redis.
    const now = new Date();
    const expiresAt = new Date(now.getTime() + windowSec * 1000);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.authRateLimit.findUnique({ where: { key: safeKey } });
        if (!existing || existing.expiresAt <= now) {
          return tx.authRateLimit.upsert({
            where: { key: safeKey },
            create: { key: safeKey, count: 1, windowStart: now, expiresAt },
            update: { count: 1, windowStart: now, expiresAt },
          });
        }
        return tx.authRateLimit.update({
          where: { key: safeKey },
          data: { count: { increment: 1 } },
        });
      });

      const retryAfterSec = Math.max(
        1,
        Math.ceil((row.expiresAt.getTime() - now.getTime()) / 1000),
      );
      return {
        allowed: row.count <= limit,
        count: row.count,
        remaining: Math.max(0, limit - row.count),
        retryAfterSec,
      };
    } catch {
      return {
        allowed: true,
        count: 1,
        remaining: Math.max(0, limit - 1),
        retryAfterSec: windowSec,
      };
    }
  }

  evaluateLoginRisk(params: {
    isNewDevice: boolean;
    failedLoginCount: number;
    isPrivilegedStaff: boolean;
    hasTrustedDevice: boolean;
    recentMfaFailure: boolean;
  }): LoginRiskEvaluation {
    const reasons: string[] = [];
    let level: RiskLevel = 'LOW';

    if (params.recentMfaFailure) {
      reasons.push('Recent failed MFA verification attempt');
      level = 'HIGH';
    }
    if (params.failedLoginCount >= 3) {
      reasons.push('Multiple recent failed login attempts');
      if (level === 'LOW') level = 'MEDIUM';
    }
    if (params.isNewDevice && !params.hasTrustedDevice) {
      reasons.push('Sign-in from an unrecognized device');
      if (level === 'LOW') level = 'MEDIUM';
    }

    const requireDeviceVerification =
      params.isNewDevice &&
      !params.hasTrustedDevice &&
      !params.isPrivilegedStaff &&
      (level === 'MEDIUM' || level === 'HIGH');

    return { level, reasons, requireDeviceVerification };
  }
}
