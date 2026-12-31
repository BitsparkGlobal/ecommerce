import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import type { AppEnv } from '../../config/env.schema';
import { DatabaseHealthService } from '../../database/database-health.service';

export interface HealthPayload {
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

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  check(): HealthPayload {
    return {
      status: 'ok',
      version: this.version,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('live')
  @SkipThrottle()
  live(): HealthPayload {
    return {
      status: 'ok',
      version: this.version,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async ready(@Res({ passthrough: true }) res: Response): Promise<HealthPayload> {
    const isDatabaseReady = await this.databaseHealth.checkDatabase();
    res.status(isDatabaseReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: isDatabaseReady ? 'ok' : 'error',
      version: this.version,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('database')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async database(@Res({ passthrough: true }) res: Response): Promise<HealthPayload> {
    const isDatabaseReady = await this.databaseHealth.checkDatabase();
    res.status(isDatabaseReady ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: isDatabaseReady ? 'ok' : 'error',
      version: this.version,
      timestamp: new Date().toISOString(),
    };
  }
}
