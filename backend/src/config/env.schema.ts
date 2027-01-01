import { z } from 'zod';

const logLevels = ['fatal', 'error', 'warn', 'log', 'info', 'debug', 'verbose'] as const;

const envSchema = z.object({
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

  // Authentication & Cryptography (configured in Hostinger hPanel for production)
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_ISSUER: z.string().trim().min(1).default('bitspark-commerce-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('bitspark-commerce-web'),
  REFRESH_TOKEN_SECRET: z.string().min(32).optional(),
  OTP_HMAC_SECRET: z.string().min(32).optional(),
  AUTH_ENCRYPTION_KEY: z.string().min(32).optional(),
  OWNER_BOOTSTRAP_EMAIL: z.string().trim().email().optional(),

  // Token & Session Policies (seconds / counts)
  AUTH_STAFF_ACCESS_TTL_SEC: z.coerce.number().int().min(60).max(1800).default(300),
  AUTH_SHOPPER_ACCESS_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(600),
  AUTH_STAFF_IDLE_TTL_SEC: z.coerce.number().int().min(300).max(86400).default(1800),
  AUTH_EMPLOYEE_IDLE_TTL_SEC: z.coerce.number().int().min(300).max(86400).default(3600),
  AUTH_STAFF_ABS_TTL_SEC: z.coerce.number().int().min(3600).max(86400).default(43200),
  AUTH_SESSION_TTL_SEC: z.coerce.number().int().min(3600).max(604800).default(86400),
  AUTH_REMEMBER_ME_TTL_SEC: z.coerce.number().int().min(86400).max(2592000).default(2592000),
  AUTH_TRUSTED_DEVICE_TTL_SEC: z.coerce.number().int().min(86400).max(7776000).default(2592000),
  AUTH_OTP_TTL_SEC: z.coerce.number().int().min(60).max(1800).default(300),
  AUTH_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
  AUTH_OTP_RESEND_COOLDOWN_SEC: z.coerce.number().int().min(30).max(600).default(60),
  AUTH_RESET_LINK_TTL_SEC: z.coerce.number().int().min(300).max(3600).default(900),

  // Hostinger SMTP Email Integration
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_SECURE: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .default(true),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  MAIL_FROM_NAME: z.string().trim().min(1).default('Bitspark Global'),
  MAIL_FROM_ADDRESS: z.string().trim().email().optional(),
  MAIL_REPLY_TO: z.string().trim().email().optional(),

  // Optional Redis (MySQL atomic fallback always active when disabled/unavailable)
  REDIS_ENABLED: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => v === true || v === 'true')
    .default(false),
  REDIS_URL: z.string().trim().min(1).optional(),

  // WebAuthn / Passkeys
  WEBAUTHN_RP_ID: z.string().trim().min(1).optional(),
  WEBAUTHN_RP_NAME: z.string().trim().min(1).default('Bitspark Global'),
  WEBAUTHN_ORIGIN: z.string().trim().url().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

function isLocalhostUrl(url: string): boolean {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

function isPlaceholderSecret(value: string): boolean {
  return /replace-with|placeholder|dev-only|changeme|example/i.test(value);
}

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(config);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;

  if (data.NODE_ENV === 'production') {
    if (!data.DATABASE_URL) {
      throw new Error('Invalid environment configuration: DATABASE_URL is required in production');
    }
    if (!data.FRONTEND_URL) {
      throw new Error('Invalid environment configuration: FRONTEND_URL is required in production');
    }
    if (isLocalhostUrl(data.FRONTEND_URL) || !data.FRONTEND_URL.startsWith('https://')) {
      throw new Error(
        'Invalid environment configuration: FRONTEND_URL must be an HTTPS non-localhost origin in production',
      );
    }
    if (data.API_URL && (isLocalhostUrl(data.API_URL) || !data.API_URL.startsWith('https://'))) {
      throw new Error(
        'Invalid environment configuration: API_URL must be an HTTPS non-localhost URL in production',
      );
    }
    if (
      data.WEBAUTHN_ORIGIN &&
      (isLocalhostUrl(data.WEBAUTHN_ORIGIN) || !data.WEBAUTHN_ORIGIN.startsWith('https://'))
    ) {
      throw new Error(
        'Invalid environment configuration: WEBAUTHN_ORIGIN must be an HTTPS non-localhost origin in production',
      );
    }
    if (data.WEBAUTHN_RP_ID && data.WEBAUTHN_RP_ID.toLowerCase() === 'localhost') {
      throw new Error(
        'Invalid environment configuration: WEBAUTHN_RP_ID cannot be localhost in production',
      );
    }
    const secretKeys = [
      'JWT_ACCESS_SECRET',
      'REFRESH_TOKEN_SECRET',
      'OTP_HMAC_SECRET',
      'AUTH_ENCRYPTION_KEY',
    ] as const;
    for (const key of secretKeys) {
      const value = data[key];
      if (value && isPlaceholderSecret(value)) {
        throw new Error(
          `Invalid environment configuration: ${key} must not use a placeholder value in production`,
        );
      }
    }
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
