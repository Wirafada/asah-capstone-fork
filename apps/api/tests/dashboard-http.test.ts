import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import { createDashboardHttp } from '../src/routes/dashboard.js';
import type { AuthService } from '../src/services/auth.service.js';
import type {
  DashboardService,
  DashboardSummary,
} from '../src/services/dashboard.service.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleSummary: DashboardSummary = {
  period: {
    dateFrom: '2026-11-18',
    dateTo: '2026-11-24',
    seriesGranularity: 'day',
  },
  stockSnapshot: {
    availableWeightKg: 26.9,
    availableFishCount: 73,
    lowStockThresholdKg: 10,
    isLowStock: false,
    currentPricePerKgIdr: 45000,
  },
  sales: {
    completedCount: 38,
    totalCashInflowIdr: 4860000,
    totalSoldWeightKg: 108,
    totalSoldFishCount: 274,
    avgRealizedPricePerKgIdr: 45000,
    pickupBreakdown: [
      {
        pickupMethod: 'pickup_at_store',
        count: 20,
        percentage: 53,
        weightKg: 57,
        cashInflowIdr: 2565000,
      },
      {
        pickupMethod: 'cod',
        count: 12,
        percentage: 31,
        weightKg: 34,
        cashInflowIdr: 1530000,
      },
      {
        pickupMethod: 'deliver',
        count: 6,
        percentage: 16,
        weightKg: 17,
        cashInflowIdr: 765000,
      },
    ],
    cashInflowSeries: [
      {
        key: '2026-11-18',
        label: '18 Nov 2026',
        shortLabel: '18 Nov',
        compactLabel: '18',
        dateFrom: '2026-11-18',
        dateTo: '2026-11-18',
        cashInflowIdr: 540000,
        transactionCount: 4,
      },
    ],
  },
  mortality: {
    eventCount: 2,
    mortalityWeightKg: 4.2,
    mortalityFishCount: 11,
    estimatedMortalityLossIdr: 189000,
  },
  harvestVsRestock: {
    harvestedWeightKg: 165,
    harvestedFishCount: 420,
    restockedWeightKg: 124.5,
    restockedFishCount: 310,
  },
};

const authHeader = { Authorization: 'Bearer valid-token' };

function setup(
  authenticated = true,
  role: 'admin' | 'customer' = 'admin',
  rateLimitConfig?: { windowMs: number; limit: number },
) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Fathir',
            email: 'admin@example.test',
            role,
          },
          userId: 'admin-1',
          sessionId: 'session-1',
        })
      : vi
          .fn()
          .mockRejectedValue(
            new HttpError(401, 'UNAUTHENTICATED', 'Sesi tidak valid.'),
          ),
  };

  const dashboardService: DashboardService = {
    getSummary: vi.fn().mockResolvedValue(sampleSummary),
  };

  const router = createDashboardHttp(
    dashboardService,
    createAdminAuthMiddleware(authService, environment.CLIENT_ORIGIN),
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    router,
  );

  return { app, dashboardService };
}

describe('Dashboard HTTP API', () => {
  it('requires authentication and admin role on GET /api/v1/admin/dashboard/summary', async () => {
    const unauth = setup(false);
    await request(unauth.app)
      .get('/api/v1/admin/dashboard/summary')
      .expect(401);

    const customer = setup(true, 'customer');
    await request(customer.app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(403);
  });

  it('returns summary metrics and passes validated date filters', async () => {
    const { app, dashboardService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?dateFrom=2026-11-18&dateTo=2026-11-24',
      )
      .set(authHeader)
      .expect(200);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual(sampleSummary);
    expect(dashboardService.getSummary).toHaveBeenCalledWith({
      dateFrom: '2026-11-18',
      dateTo: '2026-11-24',
    });
  });

  it('rejects inverted date ranges, future dates, oversized spans, and unknown query params', async () => {
    const { app, dashboardService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?dateFrom=2026-11-25&dateTo=2026-11-24',
      )
      .set(authHeader)
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(dashboardService.getSummary).not.toHaveBeenCalled();

    await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?dateFrom=2026-01-01&dateTo=9999-12-31',
      )
      .set(authHeader)
      .expect(400);

    await request(app)
      .get(
        '/api/v1/admin/dashboard/summary?dateFrom=2015-01-01&dateTo=2026-11-24',
      )
      .set(authHeader)
      .expect(400);

    await request(app)
      .get('/api/v1/admin/dashboard/summary?extra=1')
      .set(authHeader)
      .expect(400);
  });

  it('enforces rate limiting on dashboard summary', async () => {
    const { app } = setup(true, 'admin', { windowMs: 60_000, limit: 1 });
    await request(app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(200);
    const limited = await request(app)
      .get('/api/v1/admin/dashboard/summary')
      .set(authHeader)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
