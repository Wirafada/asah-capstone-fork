import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type {
  AdminProduct,
  PublicProduct,
} from '../src/repositories/product.repository.js';
import { createProductHttp } from '../src/routes/product.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { ProductService } from '../src/services/product.service.js';
import { normalizeWhatsappNumber } from '../src/validation/product.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const samplePublic: PublicProduct = {
  name: 'Ikan Gurame Segar',
  description: 'Gurame sehat dari kolam sendiri.',
  pricePerKgIdr: 45000,
  avgFishPerKg: 2.5,
  minOrderKg: 1,
  availableWeightKg: 26.9,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
};

const sampleAdmin: AdminProduct = {
  ...samplePublic,
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'gurame-segar',
  availableFishCount: 73,
  lowStockThresholdKg: 10,
  isActive: true,
  updatedAt: '2026-11-24T12:00:00.000Z',
};

const validPayload = {
  name: 'Ikan Gurame Segar',
  description: 'Gurame sehat dari kolam sendiri.',
  pricePerKgIdr: 48000,
  avgFishPerKg: 2.4,
  minOrderKg: 1.5,
  lowStockThresholdKg: 12,
  imageUrl: '',
  whatsappNumber: '+62 812-3456-7890',
  storeAddress: 'Jl. Kolam Baru No. 8, Bogor',
  operatingHours: '07.00–17.00 WIB',
};

function setup(authenticated = true) {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Admin',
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

  const productService: ProductService = {
    getPublicProduct: vi.fn().mockResolvedValue(samplePublic),
    getAdminProduct: vi.fn().mockResolvedValue(sampleAdmin),
    updateAdminProduct: vi.fn().mockImplementation(async (input) => ({
      ...sampleAdmin,
      ...input,
      updatedAt: '2026-11-24T13:00:00.000Z',
    })),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
  );
  const productRouters = createProductHttp(productService, middleware);
  const app = createApp(environment, undefined, productRouters);

  return { app, authService, productService };
}

const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };

describe('WhatsApp phone normalization', () => {
  it('normalizes 08..., +62..., and formatted numbers to 62... digits', () => {
    expect(normalizeWhatsappNumber('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsappNumber('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeWhatsappNumber('6281234567890')).toBe('6281234567890');
    expect(normalizeWhatsappNumber('12345')).toBeNull();
  });
});

describe('product HTTP contract', () => {
  it('returns active public product details without internal admin fields', async () => {
    const { app } = setup();
    const response = await request(app).get('/api/v1/product').expect(200);
    expect(response.body).toEqual({ data: { product: samplePublic } });
    expect(response.body.data.product.lowStockThresholdKg).toBeUndefined();
    expect(response.body.data.product.availableFishCount).toBeUndefined();
  });

  it('rejects unauthenticated requests to admin product endpoints', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/product').expect(401);
    await request(app)
      .get('/api/v1/admin/product')
      .set('Authorization', 'Bearer bad-token')
      .expect(401);
    await request(app)
      .put('/api/v1/admin/product')
      .set(csrf)
      .send(validPayload)
      .expect(401);
  });

  it('rejects non-admin users with 403 FORBIDDEN', async () => {
    const { authService, productService } = setup();
    vi.mocked(authService.authenticate).mockResolvedValueOnce({
      user: {
        id: 'staff-1',
        name: 'Staff',
        email: 'staff@example.test',
        role: 'staff' as unknown as 'admin',
      },
      userId: 'staff-1',
      sessionId: 'session-2',
    });
    const middleware = createAdminAuthMiddleware(
      authService,
      environment.CLIENT_ORIGIN,
    );
    const app = createApp(
      environment,
      undefined,
      createProductHttp(productService, middleware),
    );
    await request(app)
      .get('/api/v1/admin/product')
      .set('Authorization', 'Bearer staff-token')
      .expect(403);
  });

  it('enforces CSRF header and Origin on PUT /api/v1/admin/product', async () => {
    const { app } = setup();
    await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', 'Bearer valid-token')
      .send(validPayload)
      .expect(403);

    await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', 'Bearer valid-token')
      .set({ 'X-CSRF-Protection': '1', Origin: 'https://evil.example' })
      .send(validPayload)
      .expect(403);
  });

  it('validates and updates admin product settings with normalized WhatsApp number', async () => {
    const { app, productService } = setup();
    const response = await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send(validPayload)
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(productService.updateAdminProduct).toHaveBeenCalledWith({
      ...validPayload,
      imageUrl: null,
      whatsappNumber: '6281234567890',
    });
    expect(response.body.data.product.whatsappNumber).toBe('6281234567890');
    expect(response.body.data.message).toBe(
      'Pengaturan produk dan toko berhasil disimpan.',
    );
  });

  it('rejects invalid input and attempts to mutate stock fields directly', async () => {
    const { app, productService } = setup();
    const invalidResponse = await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        ...validPayload,
        pricePerKgIdr: 0,
        avgFishPerKg: 0.001,
        whatsappNumber: 'abc',
        availableWeightKg: 999,
      })
      .expect(400);

    expect(invalidResponse.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidResponse.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.pricePerKgIdr' }),
        expect.objectContaining({ path: 'body.avgFishPerKg' }),
        expect.objectContaining({ path: 'body.whatsappNumber' }),
        expect.objectContaining({ path: 'body.availableWeightKg' }),
      ]),
    );
    expect(productService.updateAdminProduct).not.toHaveBeenCalled();
  });

  it('propagates 404 PRODUCT_NOT_FOUND from service', async () => {
    const { app, productService } = setup();
    vi.mocked(productService.getPublicProduct).mockRejectedValueOnce(
      new HttpError(404, 'PRODUCT_NOT_FOUND', 'Produk belum tersedia.'),
    );
    const response = await request(app).get('/api/v1/product').expect(404);
    expect(response.body.error.code).toBe('PRODUCT_NOT_FOUND');
  });
});
