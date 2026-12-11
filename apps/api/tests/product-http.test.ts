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
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 47500,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1,
  saldo_kg: 26.9,
  url_foto: null,
  nomor_whatsapp: '6281234567890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: 'Senin–Minggu, 07.00–17.00 WIB',
  tanggal_update: '2026-11-24',
  sumber_data: 'sintetis',
  ref_sumber: 'data contoh',
};

const sampleAdmin: AdminProduct = {
  ...samplePublic,
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'gurame-segar',
  saldo_ekor: 73,
  batas_stok_menipis_kg: 10,
  aktif: true,
  diperbarui_pada: '2026-11-24T19:00:00+07:00',
};

const validPayload = {
  nama_produk: 'Ikan Gurame Segar',
  deskripsi: 'Gurame konsumsi dari kolam sendiri',
  harga_per_kg_rp: 48000,
  rata_ikan_per_kg: 3.9,
  minimal_pemesanan_kg: 1.5,
  batas_stok_menipis_kg: 12,
  url_foto: '',
  nomor_whatsapp: '+62 812-3456-7890',
  alamat: 'Kabupaten Jombang, Jawa Timur',
  jam_operasional: '07.00–17.00 WIB',
};

function setup(authenticated = true, dsApiKey?: string) {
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
      sumber_data: 'sistem',
      ref_sumber: '',
      tanggal_update: '2026-11-24',
      diperbarui_pada: '2026-11-24T20:00:00+07:00',
    })),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
    dsApiKey,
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
    expect(response.body).toEqual({ data: { produk: samplePublic } });
    expect(response.body.data.produk.batas_stok_menipis_kg).toBeUndefined();
    expect(response.body.data.produk.saldo_ekor).toBeUndefined();
  });

  it('allows read-only DS_API_KEY on GET /admin/product and rejects it on PUT /admin/product', async () => {
    const dsKey = 'ds-api-key-1234567890';
    const { app } = setup(false, dsKey);

    const viaHeader = await request(app)
      .get('/api/v1/admin/product')
      .set('X-API-Key', dsKey)
      .expect(200);
    expect(viaHeader.body.data.produk.slug).toBe('gurame-segar');

    await request(app)
      .get('/api/v1/admin/product')
      .set('Authorization', `Bearer ${dsKey}`)
      .expect(200);

    await request(app)
      .put('/api/v1/admin/product')
      .set('X-API-Key', dsKey)
      .set(csrf)
      .send(validPayload)
      .expect(403);

    await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', `Bearer ${dsKey}`)
      .set(csrf)
      .send(validPayload)
      .expect(403);

    await request(app)
      .put('/api/v1/admin/product')
      .set('X-API-Key', dsKey)
      .send(validPayload)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.code).toBe('READ_ONLY_API_KEY');
      });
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
      url_foto: null,
      nomor_whatsapp: '6281234567890',
    });
    expect(response.body.data.produk.nomor_whatsapp).toBe('6281234567890');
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
        harga_per_kg_rp: 0,
        rata_ikan_per_kg: 0.001,
        nomor_whatsapp: 'abc',
        saldo_kg: 999,
      })
      .expect(400);

    expect(invalidResponse.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidResponse.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.harga_per_kg_rp' }),
        expect.objectContaining({ path: 'body.rata_ikan_per_kg' }),
        expect.objectContaining({ path: 'body.nomor_whatsapp' }),
        expect.objectContaining({ path: 'body.saldo_kg' }),
      ]),
    );
    expect(productService.updateAdminProduct).not.toHaveBeenCalled();

    const decimalOverflow = await request(app)
      .put('/api/v1/admin/product')
      .set('Authorization', 'Bearer valid-token')
      .set(csrf)
      .send({
        ...validPayload,
        rata_ikan_per_kg: 1.239,
        harga_per_kg_rp: 1_000_000_001,
      })
      .expect(400);

    expect(decimalOverflow.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.rata_ikan_per_kg' }),
        expect.objectContaining({ path: 'body.harga_per_kg_rp' }),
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
