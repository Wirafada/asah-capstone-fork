import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { InventoryMovement } from '../src/repositories/inventory.repository.js';
import type { AdminProduct } from '../src/repositories/product.repository.js';
import { createInventoryHttp } from '../src/routes/inventory.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { InventoryService } from '../src/services/inventory.service.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleProduct: AdminProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'gurame-segar',
  name: 'Ikan Gurame Segar',
  description: 'Gurame sehat dari kolam sendiri.',
  pricePerKgIdr: 45000,
  avgFishPerKg: 2.5,
  minOrderKg: 1,
  lowStockThresholdKg: 10,
  availableWeightKg: 30,
  availableFishCount: 80,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
  isActive: true,
  updatedAt: '2026-11-24T07:30:00.000Z',
};

const sampleMovement: InventoryMovement = {
  id: '22222222-2222-4222-8222-222222222222',
  productId: sampleProduct.id,
  transactionId: null,
  reason: 'restock',
  deltaWeightKg: 30,
  deltaFishCount: 80,
  balanceWeightKg: 30,
  balanceFishCount: 80,
  notes: 'Sortir Kolam A1',
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  createdAt: '2026-11-24T00:30:00.000Z',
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

  const inventoryService: InventoryService = {
    recordMovement: vi.fn().mockResolvedValue({
      product: sampleProduct,
      movement: sampleMovement,
      message: 'Stok siap jual berhasil ditambahkan.',
    }),
    listMovements: vi.fn().mockResolvedValue({
      movements: [sampleMovement],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
  );
  const inventoryRouter = createInventoryHttp(
    inventoryService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(environment, undefined, undefined, inventoryRouter);

  return { app, authService, inventoryService };
}

describe('inventory HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/inventory/movements').expect(401);
    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set(csrf)
      .send({ reason: 'restock', weightKg: 5, fishCount: 12 })
      .expect(401);

    const authed = setup(true);
    await request(authed.app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .send({ reason: 'restock', weightKg: 5, fishCount: 12 })
      .expect(403);
  });

  it('records restock, mortality, and correction movements', async () => {
    const { app, inventoryService } = setup();

    const restockRes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'restock',
        weightKg: 30,
        fishCount: 80,
        notes: '  Sortir Kolam A1  ',
      })
      .expect(201);

    expect(restockRes.headers['cache-control']).toBe('no-store');
    expect(inventoryService.recordMovement).toHaveBeenCalledWith('admin-1', {
      reason: 'restock',
      weightKg: 30,
      fishCount: 80,
      notes: 'Sortir Kolam A1',
    });
    expect(restockRes.body.data.message).toBe(
      'Stok siap jual berhasil ditambahkan.',
    );

    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'mortality',
        weightKg: 0.5,
        fishCount: 2,
      })
      .expect(201);

    expect(inventoryService.recordMovement).toHaveBeenLastCalledWith(
      'admin-1',
      {
        reason: 'mortality',
        weightKg: 0.5,
        fishCount: 2,
        notes: '',
      },
    );

    await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'correction',
        deltaWeightKg: -0.3,
        deltaFishCount: 0,
        notes: 'Susut bobot',
      })
      .expect(201);

    expect(inventoryService.recordMovement).toHaveBeenLastCalledWith(
      'admin-1',
      {
        reason: 'correction',
        deltaWeightKg: -0.3,
        deltaFishCount: 0,
        notes: 'Susut bobot',
      },
    );
  });

  it('validates movement payloads and query parameters', async () => {
    const { app, inventoryService } = setup();

    const zeroRestock = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({ reason: 'restock', weightKg: 0, fishCount: 0 })
      .expect(400);

    expect(zeroRestock.body.error.code).toBe('VALIDATION_ERROR');
    expect(zeroRestock.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.weightKg' }),
        expect.objectContaining({ path: 'body.fishCount' }),
      ]),
    );

    const zeroCorrection = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'correction',
        deltaWeightKg: 0,
        deltaFishCount: 0,
        notes: 'Kosong',
      })
      .expect(400);

    expect(zeroCorrection.body.error.code).toBe('VALIDATION_ERROR');

    const correctionWithoutNotes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'correction',
        deltaWeightKg: -0.3,
        deltaFishCount: 0,
        notes: '   ',
      })
      .expect(400);

    expect(correctionWithoutNotes.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'body.notes' })]),
    );

    const threeDecimals = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        reason: 'restock',
        weightKg: 12.345,
        fishCount: 10,
      })
      .expect(400);

    expect(threeDecimals.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.weightKg' }),
      ]),
    );

    const badDateRange = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .query({ dateFrom: '2026-11-25', dateTo: '2026-11-20' })
      .expect(400);

    expect(badDateRange.body.error.code).toBe('VALIDATION_ERROR');
    expect(inventoryService.recordMovement).not.toHaveBeenCalled();
    expect(inventoryService.listMovements).not.toHaveBeenCalled();
  });

  it('lists paginated movements with validated filters and propagates 409', async () => {
    const { app, inventoryService } = setup();

    const listRes = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .query({
        reason: 'mortality',
        dateFrom: '2026-11-18',
        dateTo: '2026-11-24',
        page: '2',
        limit: '10',
      })
      .expect(200);

    expect(listRes.headers['cache-control']).toBe('no-store');
    expect(inventoryService.listMovements).toHaveBeenCalledWith({
      reason: 'mortality',
      dateFrom: '2026-11-18',
      dateTo: '2026-11-24',
      page: 2,
      limit: 10,
    });

    vi.mocked(inventoryService.recordMovement).mockRejectedValueOnce(
      new HttpError(
        409,
        'INSUFFICIENT_INVENTORY',
        'Stok tidak mencukupi. Sisa stok saat ini: 1,00 kg (3 ekor).',
      ),
    );

    const conflictRes = await request(app)
      .post('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({ reason: 'mortality', weightKg: 2, fishCount: 5 })
      .expect(409);

    expect(conflictRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');
  });

  it('enforces rate limiting on inventory admin endpoints', async () => {
    const { app } = setup(true, { windowMs: 60_000, limit: 2 });

    await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);
    await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);

    const limited = await request(app)
      .get('/api/v1/admin/inventory/movements')
      .set('Authorization', 'Bearer valid-token')
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
