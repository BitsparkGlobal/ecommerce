import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { AppEnv } from '../../config/env.schema';
import { DatabaseHealthService } from '../../database/database-health.service';
import { HealthController } from './health.controller';

function createMockResponse() {
  const status = jest.fn();
  return { res: { status } as unknown as Response, status };
}

function createMockConfig(version = '0.1.3') {
  return {
    get: jest.fn().mockReturnValue(version),
  } as unknown as ConfigService<AppEnv, true>;
}

describe('HealthController', () => {
  it('returns ok, version, and release for health and live checks', () => {
    const controller = new HealthController(
      {
        checkDatabase: jest.fn(),
      } as unknown as DatabaseHealthService,
      createMockConfig('0.1.3'),
    );
    const { res } = createMockResponse();
    (res as unknown as { setHeader: jest.Mock }).setHeader = jest.fn();

    const health = controller.check(res);
    expect(health.status).toBe('ok');
    expect(health.version).toBe('0.1.3');
    expect(typeof health.release).toBe('string');
    expect(controller.live(res).status).toBe('ok');
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it('returns 200 when database is ready', async () => {
    const controller = new HealthController(
      {
        checkDatabase: jest.fn().mockResolvedValue(true),
      } as unknown as DatabaseHealthService,
      createMockConfig('0.1.3'),
    );
    const { res, status } = createMockResponse();
    (res as unknown as { setHeader: jest.Mock }).setHeader = jest.fn();

    const body = await controller.ready(res);
    expect(status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(body.status).toBe('ok');
    expect(body.version).toBe('0.1.3');
  });

  it('returns 503 when database is unavailable', async () => {
    const controller = new HealthController(
      {
        checkDatabase: jest.fn().mockResolvedValue(false),
      } as unknown as DatabaseHealthService,
      createMockConfig('0.1.3'),
    );
    const { res, status } = createMockResponse();
    (res as unknown as { setHeader: jest.Mock }).setHeader = jest.fn();

    const body = await controller.database(res);
    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body.status).toBe('error');
  });
});
