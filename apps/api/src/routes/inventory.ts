import { createInventoryController } from '../controllers/inventory.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { InventoryService } from '../services/inventory.service.js';
import {
  listMovementsQuerySchema,
  recordMovementSchema,
} from '../validation/inventory.js';
import { validate } from '../validation/validate.js';

export function createInventoryHttp(
  service: InventoryService,
  middleware: AdminMiddleware,
  rateLimitConfig?: RateLimitConfig,
) {
  const controller = createInventoryController(service);
  const router = createAdminRouter(middleware, rateLimitConfig);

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
