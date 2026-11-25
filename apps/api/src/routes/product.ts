import { Router } from 'express';
import { createProductController } from '../controllers/product.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { ProductService } from '../services/product.service.js';
import { updateProductSchema } from '../validation/product.js';
import { validate } from '../validation/validate.js';

export function createProductHttp(
  service: ProductService,
  middleware: AdminMiddleware,
  rateLimitConfig?: RateLimitConfig,
) {
  const controller = createProductController(service);
  const publicRouter = Router();
  const adminRouter = createAdminRouter(middleware, rateLimitConfig);

  publicRouter.get('/', controller.getPublic);

  adminRouter.get('/', controller.getAdmin);
  adminRouter.put(
    '/',
    validate({ body: updateProductSchema }),
    controller.updateAdmin,
  );

  return { publicRouter, adminRouter };
}
