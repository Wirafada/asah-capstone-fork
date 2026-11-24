import { Router, type RequestHandler } from 'express';
import { createProductController } from '../controllers/product.controller.js';
import type { ProductService } from '../services/product.service.js';
import { updateProductSchema } from '../validation/product.js';
import { validate } from '../validation/validate.js';

export function createProductHttp(
  service: ProductService,
  middleware: { requireAdminAuth: RequestHandler; requireCsrf: RequestHandler },
) {
  const controller = createProductController(service);
  const publicRouter = Router();
  const adminRouter = Router();

  publicRouter.get('/', controller.getPublic);

  adminRouter.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  adminRouter.use(middleware.requireCsrf, middleware.requireAdminAuth);
  adminRouter.get('/', controller.getAdmin);
  adminRouter.put(
    '/',
    validate({ body: updateProductSchema }),
    controller.updateAdmin,
  );

  return { publicRouter, adminRouter };
}
