import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import type { Environment } from '../config/env.js';
import { HttpError } from '../middleware/error-handler.js';
import type { AuthService } from '../services/auth.service.js';

export const refreshCookieName = 'admin_refresh';
export function createAuthController(
  service: AuthService,
  environment: Environment['NODE_ENV'],
) {
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: environment === 'production',
    sameSite: 'lax',
    path: '/api/v1/auth',
  };
  const pending = new Set<Promise<void>>();
  const cookie = (req: Request): string | undefined => {
    const value: unknown = req.cookies?.[refreshCookieName];
    return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
      ? value
      : undefined;
  };

  const clearCookie = (res: Response) =>
    res.clearCookie(refreshCookieName, cookieOptions);

  const sendTokens = (
    res: Response,
    result: Awaited<ReturnType<AuthService['login']>>,
    message: string,
  ) => {
    const { refreshToken, expiresAt, ...data } = result;
    res.cookie(refreshCookieName, refreshToken, {
      ...cookieOptions,
      expires: expiresAt,
    });
    res.json({ data: { ...data, message } });
  };

  const requireAuth: RequestHandler = async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '');
    if (!match?.[1])
      throw new HttpError(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk untuk melanjutkan.',
      );
    res.locals.auth = await service.authenticate(match[1]);
    next();
  };

  const login: RequestHandler = async (_req, res) => {
    const { email, password } = res.locals.validated.body as {
      email: string;
      password: string;
    };
    sendTokens(res, await service.login(email, password), 'Berhasil masuk.');
  };

  const refresh: RequestHandler = async (req, res) => {
    const value = cookie(req);
    if (!value) {
      clearCookie(res);
      throw new HttpError(401, 'UNAUTHENTICATED', 'Silakan masuk kembali.');
    }
    try {
      sendTokens(res, await service.refresh(value), 'Sesi diperbarui.');
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) clearCookie(res);
      throw error;
    }
  };

  const logout: RequestHandler = async (req, res) => {
    await service.logout(cookie(req));
    clearCookie(res);
    res.json({ data: { message: 'Berhasil keluar.' } });
  };

  const me: RequestHandler = (_req, res) => {
    res.json({ data: { user: res.locals.auth.user } });
  };

  const changePassword: RequestHandler = async (_req, res) => {
    const { currentPassword, newPassword } = res.locals.validated.body as {
      currentPassword: string;
      newPassword: string;
    };
    await service.changePassword(res.locals.auth, currentPassword, newPassword);
    clearCookie(res);
    res.json({
      data: { message: 'Kata sandi berhasil diubah. Silakan masuk kembali.' },
    });
  };

  const forgotPassword: RequestHandler = (_req, res) => {
    if (!service.recoveryAvailable)
      throw new HttpError(
        503,
        'RECOVERY_UNAVAILABLE',
        'Pemulihan kata sandi melalui email belum tersedia. Silakan hubungi admin.',
      );
    const { email } = res.locals.validated.body as { email: string };
    res.status(202).json({
      data: {
        message:
          'Jika email terdaftar, tautan pemulihan akan dikirim. Periksa kotak masuk dan folder spam Anda.',
      },
    });
    // Start database lookup and SMTP after the uniform acknowledgement.
    const task = service.requestReset(email).catch(() => {
      console.error(
        'Pengiriman email pemulihan gagal. Periksa koneksi database dan SMTP.',
      );
    });
    pending.add(task);
    void task.finally(() => pending.delete(task));
  };

  const resetPassword: RequestHandler = async (_req, res) => {
    const { token, newPassword } = res.locals.validated.body as {
      token: string;
      newPassword: string;
    };
    await service.resetPassword(token, newPassword);
    clearCookie(res);
    res.json({
      data: {
        message: 'Kata sandi berhasil diatur ulang. Silakan masuk kembali.',
      },
    });
  };
  return {
    requireAuth,
    login,
    refresh,
    logout,
    me,
    changePassword,
    forgotPassword,
    resetPassword,
    drain: () => Promise.all(pending),
  };
}
