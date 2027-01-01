import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AppEnv } from '../../config/env.schema';
import { DatabaseHealthService } from '../../database/database-health.service';

interface HealthPayload {
  status: 'ok' | 'error';
  version: string;
  timestamp: string;
}

@Controller('health')
export class HealthController {
  private readonly version: string;

  constructor(
    private readonly databaseHealth: DatabaseHealthService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {
    this.version = this.configService.get('APP_VERSION', { infer: true });
  }

  private buildPayload(status: 'ok' | 'error'): HealthPayload {
    return {
      status,
      version: this.version,
      timestamp: new Date().toISOString(),
    };
  }

  private async checkReadiness(res: Response): Promise<HealthPayload> {
    const isDatabaseReady = await this.databaseHealth.checkDatabase();
    res.status(isDatabaseReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return this.buildPayload(isDatabaseReady ? 'ok' : 'error');
  }

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  check(): HealthPayload {
    return this.buildPayload('ok');
  }

  @Get('live')
  @SkipThrottle()
  live(): HealthPayload {
    return this.buildPayload('ok');
  }

  @Get('ready')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  ready(@Res({ passthrough: true }) res: Response): Promise<HealthPayload> {
    return this.checkReadiness(res);
  }

  @Get('database')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  database(@Res({ passthrough: true }) res: Response): Promise<HealthPayload> {
    return this.checkReadiness(res);
  }
}
