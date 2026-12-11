import { createExportController } from '../controllers/export.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { ExportService } from '../services/export.service.js';
import {
  exportHarvestsQuerySchema,
  exportMovementsQuerySchema,
  exportTransactionsQuerySchema,
} from '../validation/dashboard.js';
import { validate } from '../validation/validate.js';

export function createExportHttp(
  service: ExportService,
  middleware: AdminMiddleware,
  rateLimitConfig: RateLimitConfig = { windowMs: 60_000, limit: 20 },
) {
  const controller = createExportController(service);
  const router = createAdminRouter(middleware, rateLimitConfig);

  router.get(
    '/transactions.csv',
    validate({ query: exportTransactionsQuerySchema }),
    controller.exportTransactions,
  );
  router.get(
    '/harvests.csv',
    validate({ query: exportHarvestsQuerySchema }),
    controller.exportHarvests,
  );
  router.get(
    '/inventory-movements.csv',
    validate({ query: exportMovementsQuerySchema }),
    controller.exportInventoryMovements,
  );

  return router;
}
