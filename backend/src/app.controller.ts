import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppEnv } from './config/env.schema';
import { Public } from './modules/auth/decorators/auth.decorators';

@Public()
@Controller()
export class AppController {
  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  @Get()
  getInfo() {
    return {
      service: 'Bitspark Global Commerce API',
      version: this.configService.get('APP_VERSION', { infer: true }),
      status: 'ok',
    };
  }
}
