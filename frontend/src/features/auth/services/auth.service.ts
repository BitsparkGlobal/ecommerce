export interface AuthUserSummary {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  hasMfaEnabled: boolean;
  mfaVerified: boolean;
  dashboardRoute: string;
  accountStatus?: string;
}

export interface AuthApiResult {
  nextStep?: string;
  challengeId?: string;
  redirectTo?: string;
  user?: AuthUserSummary;
  trustedDeviceToken?: string;
  message?: string;
}

export async function authFetch<T = AuthApiResult>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(`/api/auth/${path.replace(/^\/+/, '')}`, {
    method: options.method ?? 'GET',
    headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
    credentials: 'same-origin',
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    message?: string | string[];
  };

  if (!response.ok) {
    const message = Array.isArray(data.message)
      ? data.message.join(' ')
      : data.message || `Request failed (${response.status})`;
    throw new Error(message);
  }

  return data;
}
