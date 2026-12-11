import cookieParser from 'cookie-parser';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthConfig, RateName } from '../config/auth-env.js';
import type { Environment } from '../config/env.js';
import { createAuthController } from '../controllers/auth.controller.js';
import { HttpError } from '../middleware/error-handler.js';
import type { AuthService } from '../services/auth.service.js';
import {
  changePasswordSchema,
  loginSchema,
  recoverySchema,
  resetPasswordSchema,
} from '../validation/auth.js';
import { validate } from '../validation/validate.js';

export function createAuthHttp(
  service: AuthService,
  config: AuthConfig,
  environment: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'> &
    Partial<Pick<Environment, 'ADMIN_ORIGIN' | 'DEVELOPER_ORIGIN'>>,
) {
  const router = Router();
  const controller = createAuthController(service, environment.NODE_ENV);
  const adminOrigin = environment.ADMIN_ORIGIN ?? environment.CLIENT_ORIGIN;
  const allowedOrigins = new Set(
    [adminOrigin, environment.DEVELOPER_ORIGIN].filter(
      (origin): origin is string => Boolean(origin),
    ),
  );
  const csrf: RequestHandler = (req, _res, next) => {
    const requestOrigin = req.get('Origin');
    const missingOriginInProd =
      environment.NODE_ENV === 'production' && !requestOrigin;
    if (
      req.get('X-CSRF-Protection') !== '1' ||
      missingOriginInProd ||
      (requestOrigin && !allowedOrigins.has(requestOrigin))
    ) {
      throw new HttpError(
        403,
        'FORBIDDEN_ORIGIN',
        'Permintaan tidak diizinkan. Muat ulang halaman dan coba lagi.',
      );
    }
    next();
  };

  const limit = (name: RateName) =>
    rateLimit({
      ...config.rates[name],
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(
          new HttpError(
            429,
            'RATE_LIMITED',
            'Terlalu banyak percobaan. Silakan coba lagi nanti.',
          ),
        ),
    });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(cookieParser());
  const refreshLimiter = limit('REFRESH');
  router.post(
    '/login',
    csrf,
    limit('LOGIN'),
    validate({ body: loginSchema }),
    controller.login,
  );
  router.post('/refresh', csrf, refreshLimiter, controller.refresh);
  // Independent budget: refresh traffic must never consume logout capacity.
  router.post('/logout', csrf, limit('REFRESH'), controller.logout);
  router.get('/me', controller.requireAuth, controller.me);
  router.post(
    '/change-password',
    csrf,
    limit('CHANGE_PASSWORD'),
    controller.requireAuth,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  router.post(
    '/forgot-password',
    csrf,
    limit('RECOVERY'),
    validate({ body: recoverySchema }),
    controller.forgotPassword,
  );
  router.post(
    '/reset-password',
    csrf,
    limit('RESET_PASSWORD'),
    validate({ body: resetPasswordSchema }),
    controller.resetPassword,
  );
  return { router, drain: controller.drain };
}
