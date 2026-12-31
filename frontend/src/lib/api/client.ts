import { getApiEndpoint, publicConfig } from '@/config/env';

export class ApiClientError extends Error {
  readonly status?: number;
  readonly code: 'TIMEOUT' | 'NETWORK' | 'HTTP' | 'ABORTED' | 'INVALID_RESPONSE';
  readonly requestId?: string;

  constructor(
    message: string,
    options: {
      status?: number;
      code: ApiClientError['code'];
      requestId?: string;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  retries?: number;
  cache?: RequestCache;
}

function shouldRetry(error: unknown, attempt: number, maxRetries: number, method: string): boolean {
  if (method !== 'GET' || attempt >= maxRetries) {
    return false;
  }
  if (error instanceof ApiClientError) {
    if (error.code === 'ABORTED' || error.code === 'INVALID_RESPONSE') {
      return false;
    }
    if (error.code === 'HTTP' && error.status !== undefined) {
      return error.status >= 500 || error.status === 429;
    }
    return true;
  }
  return false;
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? publicConfig.requestTimeoutMs;
  const maxRetries = options.retries ?? (method === 'GET' ? 1 : 0);
  const url = getApiEndpoint(path);

  let attempt = 0;

  while (true) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      if (options.signal.aborted) {
        clearTimeout(timer);
        throw new ApiClientError('Request was cancelled', { code: 'ABORTED' });
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        method,
        cache: options.cache ?? 'no-store',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });

      const requestId = response.headers.get('x-request-id') ?? undefined;

      if (!response.ok) {
        throw new ApiClientError(`Request failed with status ${response.status}`, {
          status: response.status,
          code: 'HTTP',
          requestId,
        });
      }

      try {
        return (await response.json()) as T;
      } catch (error) {
        throw new ApiClientError('Invalid JSON response received from API', {
          status: response.status,
          code: 'INVALID_RESPONSE',
          requestId,
          cause: error,
        });
      }
    } catch (error) {
      let normalized: ApiClientError;

      if (error instanceof ApiClientError) {
        normalized = error;
      } else if (timedOut) {
        normalized = new ApiClientError('Request timed out', { code: 'TIMEOUT', cause: error });
      } else if (options.signal?.aborted) {
        normalized = new ApiClientError('Request was cancelled', { code: 'ABORTED', cause: error });
      } else {
        normalized = new ApiClientError('Unable to reach API service', {
          code: 'NETWORK',
          cause: error,
        });
      }

      if (!shouldRetry(normalized, attempt, maxRetries, method)) {
        throw normalized;
      }

      attempt += 1;
      await delay(300 * attempt);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
