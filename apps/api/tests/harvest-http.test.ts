import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { HarvestRecord } from '../src/repositories/harvest.repository.js';
import { createHarvestHttp } from '../src/routes/harvest.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { HarvestService } from '../src/services/harvest.service.js';
import { getTodayJakartaYmd } from '../src/validation/harvest.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleHarvestId = '33333333-3333-4333-8333-333333333333';

const sampleHarvest: HarvestRecord = {
  id: sampleHarvestId,
  harvestDate: '2026-11-24',
  fishCount: 100,
  weightKg: 36.5,
  pondLocation: 'Kolam A1',
  notes: '80 ekor siap jual, 20 ekor kecil dikembalikan.',
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  updatedBy: 'admin-1',
  updatedByName: 'Fathir',
  createdAt: '2026-11-24T01:00:00.000Z',
  updatedAt: '2026-11-24T01:00:00.000Z',
};

const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };

function setup(
  authenticated = true,
  rateLimitConfig?: { windowMs: number; limit: number },
) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Fathir',
            email: 'admin@example.test',
            role: 'admin' as const,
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

  const harvestService: HarvestService = {
    createHarvest: vi.fn().mockResolvedValue({
      harvest: sampleHarvest,
      message: 'Catatan panen berhasil disimpan.',
    }),
    listHarvests: vi.fn().mockResolvedValue({
      harvests: [sampleHarvest],
      summary: {
        totalHarvestedWeightKg: 36.5,
        totalHarvestedFishCount: 100,
      },
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    updateHarvest: vi.fn().mockResolvedValue({
      harvest: { ...sampleHarvest, pondLocation: 'Kolam B2' },
      message: 'Catatan panen berhasil diperbarui.',
    }),
    deleteHarvest: vi.fn().mockResolvedValue({
      deletedId: sampleHarvestId,
      message: 'Catatan panen berhasil dihapus.',
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
  );
  const harvestRouter = createHarvestHttp(
    harvestService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    harvestRouter,
  );

  return { app, harvestService };
}

function getTomorrowJakartaYmd(): string {
  const today = getTodayJakartaYmd();
  const [y, m, d] = today.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return next.toISOString().slice(0, 10);
}

describe('harvest HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/harvests').expect(401);
    await request(app)
      .post('/api/v1/admin/harvests')
      .set(csrf)
      .send({
        harvestDate: '2026-11-24',
        fishCount: 100,
        weightKg: 36.5,
      })
      .expect(401);

    const authed = setup(true);
    await request(authed.app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .send({
        harvestDate: '2026-11-24',
        fishCount: 100,
        weightKg: 36.5,
      })
      .expect(403);
  });

  it('creates, lists, updates, and deletes harvest records', async () => {
    const { app, harvestService } = setup();
    const today = getTodayJakartaYmd();

    const createRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: today,
        fishCount: 100,
        weightKg: 36.5,
        pondLocation: '  Kolam A1  ',
        notes: '  Sortir pagi  ',
      })
      .expect(201);

    expect(createRes.headers['cache-control']).toBe('no-store');
    expect(harvestService.createHarvest).toHaveBeenCalledWith('admin-1', {
      harvestDate: today,
      fishCount: 100,
      weightKg: 36.5,
      pondLocation: 'Kolam A1',
      notes: 'Sortir pagi',
    });
    expect(createRes.body.data.message).toBe(
      'Catatan panen berhasil disimpan.',
    );

    const listRes = await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({
        dateFrom: '2026-11-01',
        dateTo: today,
        pondLocation: '  A1 ',
        page: '2',
        limit: '10',
      })
      .expect(200);

    expect(listRes.headers['cache-control']).toBe('no-store');
    expect(harvestService.listHarvests).toHaveBeenCalledWith({
      dateFrom: '2026-11-01',
      dateTo: today,
      pondLocation: 'A1',
      page: 2,
      limit: 10,
    });
    expect(listRes.body.data.summary).toEqual({
      totalHarvestedWeightKg: 36.5,
      totalHarvestedFishCount: 100,
    });

    const updateRes = await request(app)
      .put(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: today,
        fishCount: 95,
        weightKg: 35.25,
        pondLocation: 'Kolam B2',
      })
      .expect(200);

    expect(harvestService.updateHarvest).toHaveBeenCalledWith(
      sampleHarvestId,
      'admin-1',
      {
        harvestDate: today,
        fishCount: 95,
        weightKg: 35.25,
        pondLocation: 'Kolam B2',
        notes: '',
      },
    );
    expect(updateRes.body.data.message).toBe(
      'Catatan panen berhasil diperbarui.',
    );

    const deleteRes = await request(app)
      .delete(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .expect(200);

    expect(harvestService.deleteHarvest).toHaveBeenCalledWith(sampleHarvestId);
    expect(deleteRes.body.data.deletedId).toBe(sampleHarvestId);
  });

  it('validates payloads, route params, query filters, and propagates 404', async () => {
    const { app, harvestService } = setup();

    const futureDateRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: getTomorrowJakartaYmd(),
        fishCount: 10,
        weightKg: 4.5,
      })
      .expect(400);

    expect(futureDateRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(futureDateRes.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.harvestDate' }),
      ]),
    );

    const invalidNumbersRes = await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: '2026-02-30',
        fishCount: 0,
        weightKg: 12.345,
      })
      .expect(400);

    expect(invalidNumbersRes.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.harvestDate' }),
        expect.objectContaining({ path: 'body.fishCount' }),
        expect.objectContaining({ path: 'body.weightKg' }),
      ]),
    );

    await request(app)
      .put('/api/v1/admin/harvests/not-a-uuid')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: '2026-11-24',
        fishCount: 10,
        weightKg: 4.5,
      })
      .expect(400);

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({ dateFrom: '2026-11-25', dateTo: '2026-11-20' })
      .expect(400);

    expect(harvestService.createHarvest).not.toHaveBeenCalled();
    expect(harvestService.updateHarvest).not.toHaveBeenCalled();
    expect(harvestService.listHarvests).not.toHaveBeenCalled();

    vi.mocked(harvestService.deleteHarvest).mockRejectedValueOnce(
      new HttpError(404, 'HARVEST_NOT_FOUND', 'Catatan panen tidak ditemukan.'),
    );

    const missingRes = await request(app)
      .delete(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .expect(404);

    expect(missingRes.body.error.code).toBe('HARVEST_NOT_FOUND');

    vi.mocked(harvestService.updateHarvest).mockRejectedValueOnce(
      new HttpError(404, 'HARVEST_NOT_FOUND', 'Catatan panen tidak ditemukan.'),
    );
    const missingUpdateRes = await request(app)
      .put(`/api/v1/admin/harvests/${sampleHarvestId}`)
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: '2026-11-24',
        fishCount: 10,
        weightKg: 4.5,
      })
      .expect(404);
    expect(missingUpdateRes.body.error.code).toBe('HARVEST_NOT_FOUND');

    await request(app)
      .post('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        harvestDate: '2026-11-24',
        fishCount: 10,
        weightKg: 4.5,
        pondLocation: 'K'.repeat(121),
        notes: 'N'.repeat(1001),
      })
      .expect(400);

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .query({ dateFrom: '2026-02-30', page: '0', limit: '101' })
      .expect(400);
  });

  it('enforces rate limiting on harvest admin endpoints', async () => {
    const { app } = setup(true, { windowMs: 60_000, limit: 2 });

    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);
    await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);

    const limited = await request(app)
      .get('/api/v1/admin/harvests')
      .set('Authorization', 'Bearer valid-token')
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
