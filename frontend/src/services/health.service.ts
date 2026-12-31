import { z } from 'zod';
import { apiRequest } from '@/lib/api/client';

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'error']),
  version: z.string().optional(),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export async function fetchBackendHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health', { signal, retries: 1 });
  return healthResponseSchema.parse(data);
}

export async function fetchDatabaseHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health/database', { signal, retries: 0 });
  return healthResponseSchema.parse(data);
}

export async function fetchReadinessHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const data = await apiRequest<unknown>('/health/ready', { signal, retries: 0 });
  return healthResponseSchema.parse(data);
}
