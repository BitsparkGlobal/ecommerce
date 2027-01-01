import { z } from 'zod';

const envSchema = z.object({
  NEXT_PUBLIC_API_URL: z
    .string()
    .trim()
    .url()
    .transform((value) => value.replace(/\/+$/, ''))
    .optional(),
  NEXT_PUBLIC_APP_VERSION: z.string().trim().min(1).max(64).default('0.1.3'),
  NEXT_PUBLIC_APP_RELEASE: z.string().trim().min(1).max(64).default('unknown'),
});

const parsed = envSchema.safeParse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || undefined,
  NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION || undefined,
  NEXT_PUBLIC_APP_RELEASE: process.env.NEXT_PUBLIC_APP_RELEASE || undefined,
});

if (!parsed.success) {
  throw new Error(
    `Invalid frontend environment configuration: ${parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')}`,
  );
}

const fallbackApiUrl =
  process.env.NODE_ENV === 'production'
    ? 'https://ecommercebac.bitsparkglobal.com'
    : 'http://localhost:4000';

export const publicConfig = {
  apiUrl: parsed.data.NEXT_PUBLIC_API_URL ?? fallbackApiUrl,
  apiBasePath: '/api/v1',
  appVersion: parsed.data.NEXT_PUBLIC_APP_VERSION,
  appRelease: parsed.data.NEXT_PUBLIC_APP_RELEASE,
  requestTimeoutMs: 10000,
} as const;

export function getApiEndpoint(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return new URL(`${publicConfig.apiBasePath}${normalized}`, publicConfig.apiUrl).href;
}
