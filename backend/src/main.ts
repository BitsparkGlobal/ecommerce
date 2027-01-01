import 'reflect-metadata';
import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { type AppEnv, resolveFrontendOrigin } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  const configService = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const nodeEnv = configService.get('NODE_ENV', { infer: true });
  const port = configService.get('PORT', { infer: true });
  const appVersion = configService.get('APP_VERSION', { infer: true });
  const requestTimeoutMs = configService.get('REQUEST_TIMEOUT_MS', { infer: true });
  const trustProxy = configService.get('TRUST_PROXY', { infer: true });
  const allowedOrigin = resolveFrontendOrigin({
    NODE_ENV: nodeEnv,
    FRONTEND_URL: configService.get('FRONTEND_URL', { infer: true }),
  });

  if (trustProxy === 'true' || (typeof trustProxy === 'number' && trustProxy > 0)) {
    app.set('trust proxy', trustProxy === 'true' ? 1 : trustProxy);
  }

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cookieParser());
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });

  app.enableCors({
    origin: allowedOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    credentials: true,
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new LoggingInterceptor(), new TimeoutInterceptor(requestTimeoutMs));

  app.enableShutdownHooks();

  await app.listen(port, '0.0.0.0');

  logger.log(
    JSON.stringify({
      event: 'application_started',
      environment: nodeEnv,
      version: appVersion,
      port,
      apiBasePath: '/api/v1',
      allowedOrigin,
    }),
  );
}

void bootstrap();
