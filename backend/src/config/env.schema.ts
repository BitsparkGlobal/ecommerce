import { z } from 'zod';

const logLevels = ['fatal', 'error', 'warn', 'log', 'info', 'debug', 'verbose'] as const;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_VERSION: z.string().trim().min(1).max(64).default('0.1.3'),
  FRONTEND_URL: z
    .string()
    .trim()
    .url()
    .transform((value) => new URL(value).origin)
    .optional(),
  API_URL: z
    .string()
    .trim()
    .url()
    .transform((value) => value.replace(/\/+$/, ''))
    .optional(),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1)
    .refine(
      (value) => value.startsWith('mysql://') || value.startsWith('mariadb://'),
      'DATABASE_URL must use mysql:// or mariadb:// scheme',
    )
    .optional(),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(50).default(5),
  DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  LOG_LEVEL: z.enum(logLevels).default('info'),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  THROTTLE_TTL_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  THROTTLE_LIMIT: z.coerce.number().int().min(1).max(10000).default(120),
  TRUST_PROXY: z
    .union([z.coerce.number().int().min(0).max(5), z.enum(['true', 'false'])])
    .default(0),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;

  if (data.NODE_ENV === 'production' && !data.DATABASE_URL) {
    throw new Error('Invalid environment configuration: DATABASE_URL is required in production');
  }

  if (data.NODE_ENV === 'production' && !data.FRONTEND_URL) {
    throw new Error('Invalid environment configuration: FRONTEND_URL is required in production');
  }

  return data;
}

export function resolveFrontendOrigin(env: Pick<AppEnv, 'NODE_ENV' | 'FRONTEND_URL'>): string {
  if (env.FRONTEND_URL) {
    return env.FRONTEND_URL;
  }
  return env.NODE_ENV === 'production'
    ? 'https://ecommerce.bitsparkglobal.com'
    : 'http://localhost:3000';
}
