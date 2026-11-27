import type { RequestHandler } from 'express';
import type { DashboardService } from '../services/dashboard.service.js';
import type { DashboardSummaryQuery } from '../validation/dashboard.js';

export function createDashboardController(service: DashboardService) {
  const getSummary: RequestHandler = async (_req, res) => {
    const query = res.locals.validated.query as DashboardSummaryQuery;
    const summary = await service.getSummary(query);
    res.json({
      data: summary,
    });
  };

  return { getSummary };
}
