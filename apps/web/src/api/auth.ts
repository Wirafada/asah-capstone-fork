import axios, { type InternalAxiosRequestConfig } from 'axios';
import { apiClient } from './client';

export interface Admin {
  id: string;
  name: string;
  email: string;
  role: 'admin';
}
interface TokenResponse {
  data: {
    user: Admin;
    accessToken: string;
    expiresIn: number;
    message: string;
  };
}
export interface SessionSnapshot {
  status: 'loading' | 'authenticated' | 'anonymous' | 'unavailable';
  user: Admin | null;
  notice: string | null;
}
export interface AuthFailure {
  message: string;
  fields: Record<string, string>;
  warning: boolean;
}

export function describeAuthError(error: unknown): AuthFailure {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!status)
      return {
        message:
          'Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.',
        fields: {},
        warning: true,
      };
    if (
      status === 503 &&
      error.response?.data?.error?.code === 'RECOVERY_UNAVAILABLE'
    )
      return {
        message:
          'Pemulihan kata sandi melalui email belum tersedia. Silakan hubungi admin.',
        fields: {},
        warning: true,
      };
    if (status >= 500)
      return {
        message: 'Layanan sedang mengalami gangguan. Silakan coba lagi nanti.',
        fields: {},
        warning: false,
      };
    const failure = error.response?.data?.error;
    const fields: Record<string, string> = {};
    if (Array.isArray(failure?.details))
      for (const detail of failure.details) {
        if (
          typeof detail.path === 'string' &&
          typeof detail.message === 'string'
        )
          fields[detail.path.replace(/^body\./, '')] = detail.message;
      }
    return {
      message:
        typeof failure?.message === 'string'
          ? failure.message
          : 'Permintaan tidak berhasil. Silakan coba lagi.',
      fields,
      warning: status === 429,
    };
  }
  return {
    message: 'Permintaan tidak berhasil. Silakan coba lagi.',
    fields: {},
    warning: false,
  };
}

// This client never carries a Bearer token or retries login/recovery requests.
export const authTransport = axios.create({
  baseURL: apiClient.defaults.baseURL!,
  timeout: 10000,
  withCredentials: true,
  headers: { 'X-CSRF-Protection': '1' },
});
let accessToken: string | null = null;
let snapshot: SessionSnapshot = { status: 'loading', user: null, notice: null };
const listeners = new Set<() => void>();
let generation = 0;
let pendingRefresh: Promise<void> | undefined;
let initialization: Promise<void> | undefined;
export const getSessionSnapshot = () => snapshot;

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(next: SessionSnapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function clearSession(notice: string | null = null) {
  generation++;
  accessToken = null;
  publish({ status: 'anonymous', user: null, notice });
}

function broadcastLogout() {
  try {
    localStorage.setItem('admin-session-ended', crypto.randomUUID());
  } catch {
    /* Storage may be disabled; server revocation remains authoritative. */
  }
}
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === 'admin-session-ended')
      clearSession('Sesi telah berakhir. Silakan masuk kembali.');
  });

let localLock: Promise<void> = Promise.resolve();
function sessionLock<T>(run: () => Promise<T>): Promise<T> {
  const result = localLock.then(() => {
    if (typeof navigator !== 'undefined' && navigator.locks)
      return navigator.locks.request(
        `admin-session:${apiClient.defaults.baseURL}`,
        run,
      );
    // Single-tab fallback for browsers without Web Locks.
    return run();
  });
  localLock = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function applyTokens(result: TokenResponse, expectedGeneration: number) {
  if (generation !== expectedGeneration) return;
  accessToken = result.data.accessToken;
  publish({ status: 'authenticated', user: result.data.user, notice: null });
}

export function refreshSession(): Promise<void> {
  if (!pendingRefresh) {
    const expected = generation;
    pendingRefresh = sessionLock(async () => {
      if (generation !== expected) return;
      try {
        const result = await authTransport.post<TokenResponse>('/auth/refresh');
        applyTokens(result.data, expected);
      } catch (error) {
        if (
          generation === expected &&
          axios.isAxiosError(error) &&
          error.response?.status === 401
        )
          clearSession(
            snapshot.user
              ? 'Sesi telah berakhir. Silakan masuk kembali.'
              : null,
          );
        throw error;
      }
    }).finally(() => {
      pendingRefresh = undefined;
    });
  }
  return pendingRefresh;
}

export function restoreSession(): Promise<void> {
  initialization ??= refreshSession().catch(() => {
    if (snapshot.status !== 'anonymous' && snapshot.status !== 'authenticated')
      publish({
        status: 'unavailable',
        user: null,
        notice: 'Sesi belum dapat diperiksa. Periksa koneksi lalu coba lagi.',
      });
  });
  return initialization;
}

export function retrySession() {
  initialization = undefined;
  return restoreSession();
}

export async function signIn(email: string, password: string) {
  const expected = ++generation;
  return sessionLock(async () => {
    const result = await authTransport.post<TokenResponse>('/auth/login', {
      email,
      password,
    });
    applyTokens(result.data, expected);
    return result.data.data.message;
  });
}

export async function signOut() {
  return sessionLock(async () => {
    const result = await authTransport.post<{ data: { message: string } }>(
      '/auth/logout',
    );
    clearSession();
    broadcastLogout();
    return result.data.data.message;
  });
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string,
) {
  // The request may refresh a token; do not hold the refresh lock here.
  const result = await apiClient.post<{ data: { message: string } }>(
    '/auth/change-password',
    { currentPassword, newPassword, confirmPassword },
  );
  clearSession();
  broadcastLogout();
  return result.data.data.message;
}

export async function forgotPassword(email: string) {
  const result = await authTransport.post<{ data: { message: string } }>(
    '/auth/forgot-password',
    { email },
  );
  return result.data.data.message;
}

export async function resetPassword(
  token: string,
  newPassword: string,
  confirmPassword: string,
) {
  const result = await authTransport.post<{ data: { message: string } }>(
    '/auth/reset-password',
    { token, newPassword, confirmPassword },
  );
  clearSession();
  broadcastLogout();
  return result.data.data.message;
}

apiClient.interceptors.request.use((config) => {
  const request = config as RetriableConfig;
  request.authGeneration ??= generation;
  request.authUserId ??= snapshot.user?.id ?? null;
  if (!sameSession(request)) throw new axios.CanceledError('Session changed.');
  if (accessToken) config.headers.set('Authorization', `Bearer ${accessToken}`);
  config.headers.set('X-CSRF-Protection', '1');
  return config;
});
type RetriableConfig = InternalAxiosRequestConfig & {
  authRetried?: boolean;
  authGeneration?: number;
  authUserId?: string | null;
};

function sameSession(config: RetriableConfig) {
  return (
    config.authGeneration === generation &&
    config.authUserId === (snapshot.user?.id ?? null)
  );
}
apiClient.interceptors.response.use(
  (response) => {
    if (
      (response.config as RetriableConfig).authUserId &&
      !sameSession(response.config as RetriableConfig)
    )
      throw new axios.CanceledError('Session changed.');
    return response;
  },
  async (error: unknown) => {
    if (!axios.isAxiosError(error)) throw error;
    const config = error.config as RetriableConfig | undefined;
    if (error.response?.status !== 401 || !config || !sameSession(config))
      throw error;
    if (
      error.response.data?.error?.code !== 'TOKEN_EXPIRED' ||
      config.authRetried
    ) {
      // A response issued under an older login must not clear a newer session.
      if (
        !accessToken ||
        config.headers.get('Authorization') === `Bearer ${accessToken}`
      )
        clearSession('Sesi telah berakhir. Silakan masuk kembali.');
      throw error;
    }
    config.authRetried = true;
    // Another request may already have refreshed the token while this response was in flight.
    if (
      !accessToken ||
      config.headers.get('Authorization') === `Bearer ${accessToken}`
    )
      await refreshSession();
    if (!accessToken || !sameSession(config)) throw error;
    config.headers.set('Authorization', `Bearer ${accessToken}`);
    return apiClient.request(config);
  },
);
