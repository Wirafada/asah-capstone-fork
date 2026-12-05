import type { RequestHandler } from 'express';
import type { Environment } from '../config/env.js';
import { HttpError } from './error-handler.js';
import type { AuthService } from '../services/auth.service.js';

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createAdminAuthMiddleware(
  authService: Pick<AuthService, 'authenticate'>,
  allowedOrigins: Environment['CLIENT_ORIGIN'] | readonly string[],
) {
  const originAllowlist = new Set(
    Array.isArray(allowedOrigins) ? allowedOrigins : [allowedOrigins],
  );
  const requireAdminAuth: RequestHandler = async (req, res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '');
    if (!match?.[1]) {
      throw new HttpError(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk untuk melanjutkan.',
      );
    }
    const auth = await authService.authenticate(match[1]);
    if (auth.user.role !== 'admin') {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Akses hanya tersedia untuk admin.',
      );
    }
    res.locals.auth = auth;
    next();
  };

  const requireCsrf: RequestHandler = (req, _res, next) => {
    if (!mutatingMethods.has(req.method.toUpperCase())) {
      next();
      return;
    }
    const requestOrigin = req.get('Origin');
    if (
      req.get('X-CSRF-Protection') !== '1' ||
      (requestOrigin && !originAllowlist.has(requestOrigin))
    ) {
      throw new HttpError(
        403,
        'FORBIDDEN_ORIGIN',
        'Permintaan tidak diizinkan. Muat ulang halaman dan coba lagi.',
      );
    }
    next();
  };

  return { requireAdminAuth, requireCsrf };
}
