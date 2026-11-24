import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createInventoryController } from '../controllers/inventory.controller.js';
import { HttpError } from '../middleware/error-handler.js';
import type { InventoryService } from '../services/inventory.service.js';
import {
  listMovementsQuerySchema,
  recordMovementSchema,
} from '../validation/inventory.js';
import { validate } from '../validation/validate.js';

export function createInventoryHttp(
  service: InventoryService,
  middleware: { requireAdminAuth: RequestHandler; requireCsrf: RequestHandler },
  rateLimitConfig: { windowMs: number; limit: number } = {
    windowMs: 60_000,
    limit: 120,
  },
) {
  const controller = createInventoryController(service);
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

  router.get(
    '/movements',
    validate({ query: listMovementsQuerySchema }),
    controller.listMovements,
  );
  router.post(
    '/movements',
    validate({ body: recordMovementSchema }),
    controller.recordMovement,
  );

  return router;
}
