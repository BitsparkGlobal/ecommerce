import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { DatabaseHealthService } from '../../database/database-health.service';

export interface HealthPayload {
  status: 'ok' | 'error';
  timestamp: string;
}

@Controller('health')
export class HealthController {
  constructor(private readonly databaseHealth: DatabaseHealthService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  check(): HealthPayload {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('live')
  @SkipThrottle()
  live(): HealthPayload {
    return {
      status: 'ok',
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
      timestamp: new Date().toISOString(),
    };
  }
}
