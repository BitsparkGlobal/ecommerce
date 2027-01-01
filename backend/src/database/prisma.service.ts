import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import type { AppEnv } from '../config/env.schema';
import { redactString } from '../common/utils/redact.util';
import { PrismaClient } from '../generated/prisma/client';

function buildMariaDbAdapter(
  databaseUrl: string,
  connectionLimit: number,
  connectTimeoutMs: number,
): PrismaMariaDb {
  const parsed = new URL(databaseUrl);
  const database = parsed.pathname.replace(/^\/+/, '');

  return new PrismaMariaDb({
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(database),
    connectionLimit,
    connectTimeout: connectTimeoutMs,
    acquireTimeout: connectTimeoutMs,
  });
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly configured: boolean;
  private connected = false;

  constructor(configService: ConfigService<AppEnv, true>) {
    const databaseUrl = configService.get('DATABASE_URL', { infer: true });
    const connectionLimit = configService.get('DB_CONNECTION_LIMIT', { infer: true });
    const connectTimeoutMs = configService.get('DB_CONNECT_TIMEOUT_MS', { infer: true });
    const nodeEnv = configService.get('NODE_ENV', { infer: true });

    if (databaseUrl) {
      const adapter = buildMariaDbAdapter(databaseUrl, connectionLimit, connectTimeoutMs);
      super({
        adapter,
        log: nodeEnv === 'development' ? ['warn', 'error'] : ['error'],
      });
      this.configured = true;
    } else {
      // Allows non-database unit tests and local builds to boot without credentials.
      // Health checks will explicitly report database as unavailable.
      const fallbackAdapter = new PrismaMariaDb({
        host: '127.0.0.1',
        port: 3306,
        connectionLimit: 1,
        connectTimeout: 1000,
        acquireTimeout: 1000,
      });
      super({ adapter: fallbackAdapter, log: ['error'] });
      this.configured = false;
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async onModuleInit(): Promise<void> {
    if (!this.configured) {
      this.logger.warn(
        JSON.stringify({
          event: 'database_not_configured',
          message: 'DATABASE_URL is not set; database readiness will report unavailable.',
        }),
      );
      return;
    }

    // Warm up the connection pool asynchronously so NestJS binds to PORT immediately
    // without triggering Hostinger's 3-second listen() warning.
    // /api/v1/health/ready and /api/v1/health/database always execute a real SELECT 1 ping.
    void this.$connect()
      .then(() => {
        this.connected = true;
        this.logger.log(JSON.stringify({ event: 'database_connected' }));
      })
      .catch((error: unknown) => {
        this.connected = false;
        const reason = error instanceof Error ? redactString(error.message) : 'Unknown error';
        this.logger.error(JSON.stringify({ event: 'database_connection_failed', error: reason }));
      });
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.$disconnect();
      this.connected = false;
      this.logger.log(JSON.stringify({ event: 'database_disconnected' }));
    } catch (error) {
      const reason = error instanceof Error ? redactString(error.message) : 'Unknown error';
      this.logger.warn(JSON.stringify({ event: 'database_disconnect_error', error: reason }));
    }
  }

  async ping(timeoutMs = 3000): Promise<boolean> {
    if (!this.configured) {
      return false;
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      // Verifies both database connectivity and minimum required schema availability
      // without performing a full-table scan or running Prisma CLI on health requests.
      const result = await Promise.race([
        this.infrastructureCheck.findFirst({ select: { id: true } }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Database readiness timeout')), timeoutMs);
        }),
      ]);
      this.connected = result === null || typeof result.id === 'number';
      return this.connected;
    } catch (error) {
      this.connected = false;
      const reason = error instanceof Error ? redactString(error.message) : 'Unknown error';
      this.logger.warn(JSON.stringify({ event: 'database_readiness_failed', error: reason }));
      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}
