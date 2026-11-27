import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import type { InventoryMovement } from '../src/repositories/inventory.repository.js';
import type { AdminProduct } from '../src/repositories/product.repository.js';
import type { TransactionRecord } from '../src/repositories/transaction.repository.js';
import { createTransactionHttp } from '../src/routes/transaction.js';
import type { AuthService } from '../src/services/auth.service.js';
import type { TransactionService } from '../src/services/transaction.service.js';
import { getTodayJakartaYmd } from '../src/validation/common.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const sampleTxId = '44444444-4444-4444-8444-444444444444';

const sampleProduct: AdminProduct = {
  id: 'prod-1',
  slug: 'gurame-segar',
  name: 'Ikan Gurame Segar',
  description: 'Gurame segar.',
  pricePerKgIdr: 45000,
  avgFishPerKg: 2.5,
  minOrderKg: 1,
  lowStockThresholdKg: 10,
  availableWeightKg: 23.8,
  availableFishCount: 66,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
  isActive: true,
  updatedAt: '2026-11-24T03:30:00.000Z',
};

const sampleTransaction: TransactionRecord = {
  id: sampleTxId,
  productId: 'prod-1',
  transactionDate: '2026-11-24',
  fishCount: 7,
  weightKg: 3.1,
  pricePerKgIdr: 45000,
  cashInflowIdr: 139500,
  pickupMethod: 'cod',
  buyerName: 'Budi Santoso',
  notes: 'Gurame dibersihkan; COD pukul 11.00',
  status: 'completed',
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
  voidedByName: null,
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  createdAt: '2026-11-24T03:30:00.000Z',
};

const sampleMovement: InventoryMovement = {
  id: 'mov-1',
  productId: 'prod-1',
  transactionId: sampleTxId,
  reason: 'sale',
  deltaWeightKg: -3.1,
  deltaFishCount: -7,
  balanceWeightKg: 23.8,
  balanceFishCount: 66,
  notes: 'Penjualan • Budi Santoso',
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  createdAt: '2026-11-24T03:30:00.000Z',
};

const authHeader = { Authorization: 'Bearer valid-token' };
const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };

function setup(
  authenticated = true,
  rateLimitConfig?: { windowMs: number; limit: number },
  role: 'admin' | 'customer' = 'admin',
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

  const transactionService: TransactionService = {
    createTransaction: vi.fn().mockResolvedValue({
      transaction: sampleTransaction,
      product: sampleProduct,
      movement: sampleMovement,
      message: 'Transaksi penjualan berhasil disimpan.',
    }),
    listTransactions: vi.fn().mockResolvedValue({
      transactions: [sampleTransaction],
      summary: {
        completedCount: 1,
        totalCashInflowIdr: 139500,
        totalSoldWeightKg: 3.1,
        totalSoldFishCount: 7,
      },
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    }),
    voidTransaction: vi.fn().mockResolvedValue({
      transaction: {
        ...sampleTransaction,
        status: 'voided',
        voidReason: 'Salah memasukkan berat transaksi',
        voidedAt: '2026-11-24T04:00:00.000Z',
        voidedBy: 'admin-1',
        voidedByName: 'Fathir',
      },
      product: {
        ...sampleProduct,
        availableWeightKg: 26.9,
        availableFishCount: 73,
      },
      movement: {
        ...sampleMovement,
        id: 'mov-2',
        reason: 'void_reversal',
        deltaWeightKg: 3.1,
        deltaFishCount: 7,
        balanceWeightKg: 26.9,
        balanceFishCount: 73,
      },
      message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
    }),
  };

  const middleware = createAdminAuthMiddleware(
    authService,
    environment.CLIENT_ORIGIN,
  );
  const transactionRouter = createTransactionHttp(
    transactionService,
    middleware,
    rateLimitConfig,
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    transactionRouter,
  );

  return { app, transactionService };
}

function getTomorrowJakartaYmd(): string {
  const today = getTodayJakartaYmd();
  const [y, m, d] = today.split('-').map(Number);
  const next = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return next.toISOString().slice(0, 10);
}

describe('transaction HTTP contract', () => {
  it('rejects unauthenticated and non-CSRF requests', async () => {
    const { app } = setup(false);
    await request(app).get('/api/v1/admin/transactions').expect(401);
    await request(app)
      .post('/api/v1/admin/transactions')
      .set(csrf)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
      })
      .expect(401);

    const nonAdmin = setup(true, undefined, 'customer').app;
    await request(nonAdmin)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(403);

    const authed = setup(true).app;
    await request(authed)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
      })
      .expect(403);
    await request(authed)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .send({ voidReason: 'Salah catat' })
      .expect(403);
  });

  it('validates transaction creation and void payloads', async () => {
    const { app, transactionService } = setup();
    const tomorrow = getTomorrowJakartaYmd();

    const invalidDate = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: tomorrow,
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
      })
      .expect(400);
    expect(invalidDate.body.error.code).toBe('VALIDATION_ERROR');

    const invalidPrecision = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 7,
        weightKg: 3.125,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
      })
      .expect(400);
    expect(invalidPrecision.body.error.details[0].path).toBe('body.weightKg');

    const invalidMethod = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'courier',
      })
      .expect(400);
    expect(invalidMethod.body.error.details[0].path).toBe('body.pickupMethod');

    await request(app)
      .post('/api/v1/admin/transactions/not-a-uuid/void')
      .set(authHeader)
      .set(csrf)
      .send({ voidReason: 'Salah catat' })
      .expect(400);

    const emptyVoidReason = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ voidReason: '   ' })
      .expect(400);
    expect(emptyVoidReason.body.error.details[0].path).toBe('body.voidReason');

    const unknownField = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        cashInflowIdr: 1,
      })
      .expect(400);
    expect(unknownField.body.error.code).toBe('VALIDATION_ERROR');

    expect(transactionService.createTransaction).not.toHaveBeenCalled();
    expect(transactionService.voidTransaction).not.toHaveBeenCalled();
  });

  it('creates, lists with filters, and voids transactions cleanly', async () => {
    const { app, transactionService } = setup();
    const today = getTodayJakartaYmd();

    const createRes = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: today,
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        buyerName: '  Budi Santoso  ',
        notes: '  Gurame dibersihkan  ',
      })
      .expect(201);

    expect(createRes.body.data.transaction.cashInflowIdr).toBe(139500);
    expect(transactionService.createTransaction).toHaveBeenCalledWith(
      'admin-1',
      {
        transactionDate: today,
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        buyerName: 'Budi Santoso',
        notes: 'Gurame dibersihkan',
      },
    );

    const listRes = await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .query({
        dateFrom: '2026-11-01',
        dateTo: '2026-11-30',
        pickupMethod: 'cod',
        status: 'completed',
        page: 1,
        limit: 20,
      })
      .expect(200);

    expect(listRes.body.data.transactions).toHaveLength(1);
    expect(listRes.body.data.summary.totalCashInflowIdr).toBe(139500);
    expect(transactionService.listTransactions).toHaveBeenCalledWith({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
      pickupMethod: 'cod',
      status: 'completed',
      page: 1,
      limit: 20,
    });

    await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .query({ dateFrom: '2026-11-25', dateTo: '2026-11-01' })
      .expect(400);

    const voidRes = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ voidReason: '  Salah memasukkan berat transaksi  ' })
      .expect(200);

    expect(voidRes.body.data.transaction.status).toBe('voided');
    expect(transactionService.voidTransaction).toHaveBeenCalledWith(
      sampleTxId,
      'admin-1',
      { voidReason: 'Salah memasukkan berat transaksi' },
    );
  });

  it('propagates 409 INSUFFICIENT_INVENTORY, 409 ALREADY_VOIDED, 404 TRANSACTION_NOT_FOUND, and 429 rate limits', async () => {
    const { app, transactionService } = setup(true, {
      windowMs: 60_000,
      limit: 4,
    });

    vi.mocked(transactionService.createTransaction).mockRejectedValueOnce(
      new HttpError(
        409,
        'INSUFFICIENT_INVENTORY',
        'Stok tidak mencukupi.',
        [{ path: 'body.weightKg', message: 'Berat melebihi stok.' }],
        { availableWeightKg: 26.9, availableFishCount: 73 },
      ),
    );

    const conflictRes = await request(app)
      .post('/api/v1/admin/transactions')
      .set(authHeader)
      .set(csrf)
      .send({
        transactionDate: getTodayJakartaYmd(),
        fishCount: 10,
        weightKg: 30,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
      })
      .expect(409);

    expect(conflictRes.body.error.code).toBe('INSUFFICIENT_INVENTORY');
    expect(conflictRes.body.error.meta).toEqual({
      availableWeightKg: 26.9,
      availableFishCount: 73,
    });

    vi.mocked(transactionService.voidTransaction).mockRejectedValueOnce(
      new HttpError(409, 'ALREADY_VOIDED', 'Sudah dibatalkan.'),
    );

    const voidConflict = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ voidReason: 'Ulangi batal' })
      .expect(409);
    expect(voidConflict.body.error.code).toBe('ALREADY_VOIDED');

    vi.mocked(transactionService.voidTransaction).mockRejectedValueOnce(
      new HttpError(404, 'TRANSACTION_NOT_FOUND', 'Transaksi tidak ditemukan.'),
    );
    const missingVoid = await request(app)
      .post(`/api/v1/admin/transactions/${sampleTxId}/void`)
      .set(authHeader)
      .set(csrf)
      .send({ voidReason: 'Tidak ada' })
      .expect(404);
    expect(missingVoid.body.error.code).toBe('TRANSACTION_NOT_FOUND');

    await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(200);
    const limited = await request(app)
      .get('/api/v1/admin/transactions')
      .set(authHeader)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });
});
