import {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const user = {
  id: 'admin',
  name: 'Admin',
  email: 'admin@example.test',
  role: 'admin' as const,
};
const response = (token: string) => ({
  data: {
    data: {
      user,
      accessToken: token,
      expiresIn: 900,
      message: 'Berhasil masuk.',
    },
  },
});

function rejectHttp(
  status: number,
  code: string,
  config?: InternalAxiosRequestConfig,
) {
  return new AxiosError('HTTP error', undefined, config, undefined, {
    status,
    statusText: '',
    headers: {},
    config: config ?? { headers: new AxiosHeaders() },
    data: { error: { code } },
  });
}
beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('in-memory session lifecycle', () => {
  it('restores once despite duplicate initialization and uses a cross-tab Web Lock', async () => {
    const request = vi.fn(async (_name: string, run: () => Promise<void>) =>
      run(),
    );
    vi.stubGlobal('navigator', { locks: { request } });
    try {
      const auth = await import('../src/api/auth');
      const post = vi
        .spyOn(auth.authTransport, 'post')
        .mockResolvedValue(response('restored-token'));
      await Promise.all([auth.restoreSession(), auth.restoreSession()]);
      expect(post).toHaveBeenCalledOnce();
      expect(request).toHaveBeenCalledOnce();
      expect(auth.getSessionSnapshot()).toMatchObject({
        status: 'authenticated',
        user,
      });
      expect(auth.authTransport.defaults.withCredentials).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('distinguishes unauthenticated sessions from temporary server failure', async () => {
    const auth = await import('../src/api/auth');
    const post = vi
      .spyOn(auth.authTransport, 'post')
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce(response('restored'));
    await auth.restoreSession();
    expect(auth.getSessionSnapshot().status).toBe('unavailable');
    await auth.retrySession();
    expect(auth.getSessionSnapshot().status).toBe('authenticated');
    post.mockRejectedValueOnce(rejectHttp(401, 'UNAUTHENTICATED'));
    await expect(auth.refreshSession()).rejects.toBeDefined();
    expect(auth.getSessionSnapshot().status).toBe('anonymous');
  });
  it('coordinates simultaneous expirations and retries each protected request once', async () => {
    const auth = await import('../src/api/auth');
    const { apiClient } = await import('../src/api/client');
    const post = vi
      .spyOn(auth.authTransport, 'post')
      .mockResolvedValueOnce(response('old-token'));
    await auth.signIn(user.email, 'test password');
    post.mockResolvedValueOnce(response('new-token'));
    const calls: string[] = [];
    apiClient.defaults.adapter = async (config) => {
      const header = String(config.headers.get('Authorization'));
      calls.push(header);
      if (header === 'Bearer old-token')
        throw rejectHttp(401, 'TOKEN_EXPIRED', config);
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: { data: { user } },
      };
    };
    await Promise.all([apiClient.get('/auth/me'), apiClient.get('/auth/me')]);
    expect(post).toHaveBeenCalledTimes(2); // One login and one shared refresh.
    expect(
      calls.filter((header) => header === 'Bearer old-token'),
    ).toHaveLength(2);
    expect(
      calls.filter((header) => header === 'Bearer new-token'),
    ).toHaveLength(2);
    expect(localStorage.getItem('accessToken')).toBeNull();
  });
  it('never loops when the retried request is rejected', async () => {
    const auth = await import('../src/api/auth');
    const { apiClient } = await import('../src/api/client');
    const post = vi
      .spyOn(auth.authTransport, 'post')
      .mockResolvedValue(response('token'));
    await auth.signIn(user.email, 'test password');
    apiClient.defaults.adapter = async (config) => {
      throw rejectHttp(401, 'TOKEN_EXPIRED', config);
    };
    await expect(apiClient.get('/auth/me')).rejects.toBeDefined();
    expect(post).toHaveBeenCalledTimes(2);
    expect(auth.getSessionSnapshot().status).toBe('anonymous');
  });
  it('keeps the current session on refresh network failure and failed logout', async () => {
    const auth = await import('../src/api/auth');
    const post = vi
      .spyOn(auth.authTransport, 'post')
      .mockResolvedValueOnce(response('token'));
    await auth.signIn(user.email, 'test password');
    post.mockRejectedValue(new AxiosError('Network Error'));
    await expect(auth.refreshSession()).rejects.toBeDefined();
    expect(auth.getSessionSnapshot().status).toBe('authenticated');
    await expect(auth.signOut()).rejects.toBeDefined();
    expect(auth.getSessionSnapshot().status).toBe('authenticated');
  });
  it('discards a late refresh response after another tab ends the session', async () => {
    const auth = await import('../src/api/auth');
    let complete!: (value: ReturnType<typeof response>) => void;
    vi.spyOn(auth.authTransport, 'post').mockReturnValue(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const pending = auth.refreshSession();
    await Promise.resolve();
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'admin-session-ended',
        newValue: 'event',
      }),
    );
    complete(response('stale-token'));
    await pending;
    expect(auth.getSessionSnapshot().status).toBe('anonymous');
  });
  it.each(['before-response', 'during-refresh'])(
    'does not replay mutations after a login change: %s',
    async (timing) => {
      const auth = await import('../src/api/auth');
      const { apiClient } = await import('../src/api/client');
      const post = vi
        .spyOn(auth.authTransport, 'post')
        .mockResolvedValue(response('old-token'));
      await auth.signIn(user.email, 'test password');
      let rejectOld!: () => void;
      let completeRefresh!: (value: ReturnType<typeof response>) => void;
      const adapter = vi.fn(
        (config: InternalAxiosRequestConfig) =>
          new Promise<never>((_resolve, reject) => {
            rejectOld = () => reject(rejectHttp(401, 'TOKEN_EXPIRED', config));
          }),
      );
      apiClient.defaults.adapter = adapter;
      const pending = apiClient.post('/auth/change-password', {
        currentPassword: 'old',
        newPassword: 'new',
      });
      const rejected = expect(pending).rejects.toBeDefined();
      await vi.waitFor(() => expect(rejectOld).toBeDefined());
      if (timing === 'during-refresh') {
        post.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              completeRefresh = resolve;
            }),
        );
        rejectOld();
        await vi.waitFor(() => expect(completeRefresh).toBeDefined());
      }
      post.mockResolvedValueOnce(response('new-token'));
      const login = auth.signIn('other@example.test', 'new password');
      if (timing === 'during-refresh')
        completeRefresh(response('refreshed-old-token'));
      await login;
      if (timing === 'before-response') rejectOld();
      await rejected;
      expect(adapter).toHaveBeenCalledOnce();
      expect(auth.getSessionSnapshot().status).toBe('authenticated');
    },
  );

  it('does not clear a newer login when an older request returns unauthorized', async () => {
    const auth = await import('../src/api/auth');
    const { apiClient } = await import('../src/api/client');
    const post = vi
      .spyOn(auth.authTransport, 'post')
      .mockResolvedValueOnce(response('old-token'));
    await auth.signIn(user.email, 'test password');
    let rejectOld!: () => void;
    apiClient.defaults.adapter = (config) =>
      new Promise((_resolve, reject) => {
        rejectOld = () => reject(rejectHttp(401, 'UNAUTHENTICATED', config));
      });
    const pending = apiClient.get('/auth/me');
    const rejected = expect(pending).rejects.toBeDefined();
    await vi.waitFor(() => expect(rejectOld).toBeDefined());
    post.mockResolvedValueOnce(response('new-token'));
    await auth.signIn(user.email, 'new test password');
    rejectOld();
    await rejected;
    expect(auth.getSessionSnapshot().status).toBe('authenticated');
  });
});
