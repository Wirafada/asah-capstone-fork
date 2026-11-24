import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createProductController } from '../controllers/product.controller.js';
import { HttpError } from '../middleware/error-handler.js';
import type { ProductService } from '../services/product.service.js';
import { updateProductSchema } from '../validation/product.js';
import { validate } from '../validation/validate.js';

export function createProductHttp(
  service: ProductService,
  middleware: { requireAdminAuth: RequestHandler; requireCsrf: RequestHandler },
  rateLimitConfig: { windowMs: number; limit: number } = {
    windowMs: 60_000,
    limit: 120,
  },
) {
  const controller = createProductController(service);
  const publicRouter = Router();
  const adminRouter = Router();
  const adminLimiter = rateLimit({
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

  publicRouter.get('/', controller.getPublic);

  adminRouter.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  adminRouter.use(
    adminLimiter,
    middleware.requireCsrf,
    middleware.requireAdminAuth,
  );
  adminRouter.get('/', controller.getAdmin);
  adminRouter.put(
    '/',
    validate({ body: updateProductSchema }),
    controller.updateAdmin,
  );

  return { publicRouter, adminRouter };
}
