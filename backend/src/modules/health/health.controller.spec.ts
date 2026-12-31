import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { DatabaseHealthService } from '../../database/database-health.service';
import { HealthController } from './health.controller';

function createMockResponse() {
  const status = jest.fn();
  return { res: { status } as unknown as Response, status };
}

describe('HealthController', () => {
  it('returns ok for health and live checks', () => {
    const controller = new HealthController({
      checkDatabase: jest.fn(),
    } as unknown as DatabaseHealthService);

    expect(controller.check().status).toBe('ok');
    expect(controller.live().status).toBe('ok');
    expect(Number.isNaN(Date.parse(controller.check().timestamp))).toBe(false);
  });

  it('returns 200 when database is ready', async () => {
    const controller = new HealthController({
      checkDatabase: jest.fn().mockResolvedValue(true),
    } as unknown as DatabaseHealthService);
    const { res, status } = createMockResponse();

    const body = await controller.ready(res);
    expect(status).toHaveBeenCalledWith(HttpStatus.OK);
    expect(body.status).toBe('ok');
  });

  it('returns 503 when database is unavailable', async () => {
    const controller = new HealthController({
      checkDatabase: jest.fn().mockResolvedValue(false),
    } as unknown as DatabaseHealthService);
    const { res, status } = createMockResponse();

    const body = await controller.database(res);
    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(body.status).toBe('error');
  });
});
