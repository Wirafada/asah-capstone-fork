import cookieParser from 'cookie-parser';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Environment } from '../config/env.js';
import { createDeveloperController } from '../controllers/developer.controller.js';
import type { RateLimitConfig } from '../middleware/admin-router.js';
import { HttpError } from '../middleware/error-handler.js';
import type { DeveloperAuthService } from '../services/developer-auth.service.js';
import { developerUnlockSchema } from '../validation/developer.js';
import { validate } from '../validation/validate.js';

export function createDeveloperHttp(
  service: DeveloperAuthService,
  environment: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'> &
    Partial<Pick<Environment, 'ADMIN_ORIGIN' | 'DEVELOPER_ORIGIN'>>,
  rateLimitConfig: RateLimitConfig = { windowMs: 900_000, limit: 10 },
) {
  const router = Router();
  const controller = createDeveloperController(service, environment.NODE_ENV);
  const allowedOrigins = new Set(
    (environment.NODE_ENV === 'production' && environment.DEVELOPER_ORIGIN
      ? [environment.DEVELOPER_ORIGIN]
      : [
          environment.CLIENT_ORIGIN,
          environment.ADMIN_ORIGIN,
          environment.DEVELOPER_ORIGIN,
        ]
    ).filter((origin): origin is string => Boolean(origin)),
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

  const unlockLimiter = rateLimit({
    ...rateLimitConfig,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new HttpError(
          429,
          'RATE_LIMITED',
          'Too many unlock attempts. Please try again later.',
        ),
      ),
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(cookieParser());

  router.get('/session', controller.getSession);
  router.post(
    '/auth',
    csrf,
    unlockLimiter,
    validate({ body: developerUnlockSchema }),
    controller.unlock,
  );
  router.post('/logout', csrf, controller.logout);
  router.get('/docs', controller.requireAccess, controller.getDocs);
  router.get(
    '/openapi.json',
    controller.requireAccess,
    controller.getOpenApiSpec,
  );

  return router;
}
