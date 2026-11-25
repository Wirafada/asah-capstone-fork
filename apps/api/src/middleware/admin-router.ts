import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError } from './error-handler.js';

export interface AdminMiddleware {
  requireAdminAuth: RequestHandler;
  requireCsrf: RequestHandler;
}

export interface RateLimitConfig {
  windowMs: number;
  limit: number;
}

export function createAdminRouter(
  middleware: AdminMiddleware,
  rateLimitConfig: RateLimitConfig = { windowMs: 60_000, limit: 120 },
): Router {
  const router = Router();
  const limiter = rateLimit({
    ...rateLimitConfig,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new HttpError(
          429,
          'RATE_LIMITED',
          'Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.',
        ),
      ),
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(limiter, middleware.requireCsrf, middleware.requireAdminAuth);

  return router;
}
