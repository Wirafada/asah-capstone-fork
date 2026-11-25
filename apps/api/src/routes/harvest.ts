import { createHarvestController } from '../controllers/harvest.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { HarvestService } from '../services/harvest.service.js';
import {
  harvestIdParamsSchema,
  harvestPayloadSchema,
  listHarvestsQuerySchema,
} from '../validation/harvest.js';
import { validate } from '../validation/validate.js';

export function createHarvestHttp(
  service: HarvestService,
  middleware: AdminMiddleware,
  rateLimitConfig?: RateLimitConfig,
) {
  const controller = createHarvestController(service);
  const router = createAdminRouter(middleware, rateLimitConfig);

  router.get(
    '/',
    validate({ query: listHarvestsQuerySchema }),
    controller.listHarvests,
  );
  router.post(
    '/',
    validate({ body: harvestPayloadSchema }),
    controller.createHarvest,
  );
  router.put(
    '/:id',
    validate({ params: harvestIdParamsSchema, body: harvestPayloadSchema }),
    controller.updateHarvest,
  );
  router.delete(
    '/:id',
    validate({ params: harvestIdParamsSchema }),
    controller.deleteHarvest,
  );

  return router;
}
