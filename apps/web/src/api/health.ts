import { apiClient } from './client';

interface HealthResponse {
  data: { status: 'ok' };
}

export async function getHealth(signal: AbortSignal): Promise<void> {
  const response = await apiClient.get<HealthResponse>('/health', { signal });
  if (response.data.data?.status !== 'ok') {
    throw new Error('The API returned an unexpected health response.');
  }
}
