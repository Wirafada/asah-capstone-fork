import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../src/api/client';
import { getHealth } from '../src/api/health';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('health API service', () => {
  it('uses the shared Axios client and forwards cancellation', async () => {
    const get = vi
      .spyOn(apiClient, 'get')
      .mockResolvedValue({ data: { data: { status: 'ok' } } });
    const signal = new AbortController().signal;
    await expect(getHealth(signal)).resolves.toBeUndefined();
    expect(get).toHaveBeenCalledWith('/health', { signal });
    expect(apiClient.defaults.timeout).toBe(10_000);
  });

  it('rejects an unexpected health response', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { data: { status: 'unknown' } },
    });
    await expect(getHealth(new AbortController().signal)).rejects.toThrow(
      'unexpected health response',
    );
  });
});
