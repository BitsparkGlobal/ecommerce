import { z } from 'zod';
import { apiRequest } from '@/lib/api/client';

const healthResponseSchema = z.object({
  status: z.enum(['ok', 'error']),
  version: z.string().optional(),
  release: z.string().optional(),
  timestamp: z.string(),
});

type HealthResponse = z.infer<typeof healthResponseSchema>;

export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health', { signal, retries: 1 });
  return healthResponseSchema.parse(data);
}

export async function fetchDatabaseHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health/database', { signal, retries: 0 });
  return healthResponseSchema.parse(data);
}
