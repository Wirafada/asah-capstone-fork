import { createDashboardController } from '../controllers/dashboard.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { DashboardService } from '../services/dashboard.service.js';
import { dashboardSummaryQuerySchema } from '../validation/dashboard.js';
import { validate } from '../validation/validate.js';

export function createDashboardHttp(
  service: DashboardService,
  middleware: AdminMiddleware,
  rateLimitConfig?: RateLimitConfig,
) {
  const controller = createDashboardController(service);
  const router = createAdminRouter(middleware, rateLimitConfig);

  router.get(
    '/summary',
    validate({ query: dashboardSummaryQuerySchema }),
    controller.getSummary,
  );

  return router;
}
