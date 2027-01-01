import { NextRequest, NextResponse } from 'next/server';
import { publicConfig } from '@/config/env';

const ALLOWED_PATHS = new Set([
  'register',
  'login',
  'logout',
  'logout-all',
  'refresh',
  'me',
  'state',
  'email/verify',
  'email/resend',
  'email/change',
  'email/change/confirm',
  'password/forgot',
  'password/reset',
  'password/change',
  'mfa/setup',
  'mfa/confirm',
  'mfa/verify',
  'mfa/disable',
  'recovery-codes/regenerate',
  'passkeys',
  'passkeys/registration/options',
  'passkeys/registration/verify',
  'passkeys/authentication/options',
  'passkeys/authentication/verify',
  'sessions',
  'sessions/revoke-others',
  'devices',
  'devices/verify',
  'login-history',
  'security-events',
  'invitations',
  'invitations/accept',
  'setup/complete',
  'reauthenticate',
  'guidance',
]);

const DYNAMIC_ALLOWED = [
  /^passkeys\/[a-zA-Z0-9_-]{1,64}$/,
  /^sessions\/[a-zA-Z0-9_-]{1,64}$/,
  /^devices\/[a-zA-Z0-9_-]{1,64}$/,
  /^invitations\/[a-zA-Z0-9_-]{1,64}$/,
];

const ACCESS_COOKIE = 'bsg_access_token';
const REFRESH_COOKIE = 'bsg_refresh_token';
const isProd = process.env.NODE_ENV === 'production';

function isAllowedPath(path: string): boolean {
  if (ALLOWED_PATHS.has(path)) return true;
  return DYNAMIC_ALLOWED.some((regex) => regex.test(path));
}

function validateOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD') return true;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const expected = request.nextUrl.origin;
  return origin === expected;
}

async function handleProxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const joined = path.join('/');

  if (!isAllowedPath(joined)) {
    return NextResponse.json({ message: 'Route not allowed.' }, { status: 404 });
  }

  if (!validateOrigin(request)) {
    return NextResponse.json({ message: 'Invalid request origin.' }, { status: 403 });
  }

  const targetUrl = `${publicConfig.apiUrl}/api/v1/auth/${joined}${request.nextUrl.search}`;
  const headers = new Headers();
  headers.set('Accept', 'application/json');

  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  const userAgent = request.headers.get('user-agent');
  if (userAgent) headers.set('User-Agent', userAgent);

  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const cookieParts: string[] = [];
  if (accessToken) cookieParts.push(`${ACCESS_COOKIE}=${encodeURIComponent(accessToken)}`);
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) cookieParts.push(`${REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}`);
  if (cookieParts.length > 0) {
    headers.set('Cookie', cookieParts.join('; '));
  }

  const hasBody = !['GET', 'HEAD'].includes(request.method.toUpperCase());
  const body = hasBody ? await request.text() : undefined;

  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: hasBody && body ? body : undefined,
    cache: 'no-store',
  });

  const payloadText = await upstream.text();
  let data: Record<string, unknown> = {};
  try {
    data = payloadText ? (JSON.parse(payloadText) as Record<string, unknown>) : {};
  } catch {
    data = { message: payloadText };
  }

  // Strip raw tokens from JSON sent to the browser; store them exclusively in HttpOnly cookies.
  const tokens = data.tokens as
    | {
        accessToken?: string;
        accessExpiresInSec?: number;
        refreshToken?: string;
        refreshExpiresAt?: string;
      }
    | undefined;
  if (tokens) {
    delete data.tokens;
  }

  const response = NextResponse.json(data, { status: upstream.status });
  response.headers.set('Cache-Control', 'no-store');

  if (tokens?.accessToken && tokens?.refreshToken) {
    response.cookies.set(ACCESS_COOKIE, tokens.accessToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: tokens.accessExpiresInSec ?? 600,
    });
    response.cookies.set(REFRESH_COOKIE, tokens.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      path: '/api/auth',
      expires: tokens.refreshExpiresAt ? new Date(tokens.refreshExpiresAt) : undefined,
    });
  }

  if (
    joined === 'logout' ||
    joined === 'logout-all' ||
    joined === 'password/change' ||
    (joined === 'refresh' && !upstream.ok)
  ) {
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.set(REFRESH_COOKIE, '', { path: '/api/auth', maxAge: 0 });
  }

  return response;
}

export const GET = handleProxy;
export const POST = handleProxy;
export const PATCH = handleProxy;
export const DELETE = handleProxy;
