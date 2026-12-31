import 'reflect-metadata';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

@Controller()
class StatusController {
  @Get()
  index() {
    return { service: 'Bitspark Commerce', health: '/api/health' };
  }

  @Get('api/health')
  health() {
    return { status: 'ok', service: 'bitspark-api' };
  }
}

@Module({ controllers: [StatusController] })
class AppModule {}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const origin = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production'
    ? 'https://ecommerce.bitsparkglobal.com' : 'http://localhost:3000');
  app.enableCors({ origin: new URL(origin).origin });
  await app.listen(Number(process.env.PORT || 4000), '0.0.0.0');
}

void bootstrap();
