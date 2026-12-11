import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { HttpError } from '../../src/middleware/error-handler.js';
import { createHarvestService } from '../../src/services/harvest.service.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `inventory_test_${randomUUID().replaceAll('-', '')}`;
const adminPool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
const pool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
  options: `-c search_path=${schema}`,
});

let schemaCreated = false;
let adminId = '';

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});

beforeEach(async () => {
  await pool.query('TRUNCATE inventory_movements, products, users CASCADE');
  await seedAdmin(pool, {
    ADMIN_NAME: 'Pemilik',
    ADMIN_EMAIL: 'admin@example.test',
    ADMIN_PASSWORD: 'correct horse battery staple',
  });
  const userRow = await pool.query<{ id: string }>(
    'SELECT id FROM users LIMIT 1',
  );
  adminId = userRow.rows[0]!.id;
  await seedProduct(pool);
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL inventory integration', () => {
  it('supports migration down/up and enforces inventory_movements CHECK constraints', async () => {
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);
    await seedAdmin(pool, {
      ADMIN_NAME: 'Pemilik',
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    const userRow = await pool.query<{ id: string }>(
      'SELECT id FROM users LIMIT 1',
    );
    adminId = userRow.rows[0]!.id;
    await seedProduct(pool);

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    const productId = productRow.rows[0]!.id;

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, 'masuk', -1.00, 5, 1.00, 5, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, 'koreksi', 0.00, 0, 1.00, 5, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by)
         VALUES ($1, $2, 'kematian', -1.00, -2, -1.00, 0, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('records masuk, kematian, and koreksi atomically with accurate balance snapshots', async () => {
    const harvestService = createHarvestService(pool);
    const service = createInventoryService(pool);

    const harvest = await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 100,
      berat_kg: 40,
      kolam: 'Kolam Budidaya 1',
      catatan: 'Panen untuk sortir',
    });

    const restock = await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 30,
      jumlah_ekor: 80,
      id_referensi: harvest.panen.id_panen,
      keterangan: 'Sortir Kolam Budidaya 1',
    });
    expect(restock.produk).toMatchObject({
      saldo_kg: 30,
      saldo_ekor: 80,
    });
    expect(restock.mutasi).toMatchObject({
      jenis: 'masuk',
      perubahan_kg: 30,
      perubahan_ekor: 80,
      saldo_kg: 30,
      saldo_ekor: 80,
      id_referensi: 'PN001',
      admin: 'Pemilik',
      sumber_data: 'sistem',
    });
    expect(restock.mutasi.id_mutasi).toMatch(/^MS\d{4,}$/);

    const correction = await service.recordMovement(adminId, {
      jenis: 'koreksi',
      perubahan_kg: -0.3,
      perubahan_ekor: 0,
      keterangan: 'Susut bobot',
    });
    expect(correction.produk).toMatchObject({
      saldo_kg: 29.7,
      saldo_ekor: 80,
    });

    const mortality = await service.recordMovement(adminId, {
      jenis: 'kematian',
      berat_kg: 0.5,
      jumlah_ekor: 2,
      keterangan: 'Kolam jual',
    });
    expect(mortality.produk).toMatchObject({
      saldo_kg: 29.2,
      saldo_ekor: 78,
    });
    expect(mortality.mutasi).toMatchObject({
      perubahan_kg: -0.5,
      perubahan_ekor: -2,
      saldo_kg: 29.2,
      saldo_ekor: 78,
      id_referensi: null,
    });
  });

  it('prevents negative inventory under concurrent mortality deductions', async () => {
    const service = createInventoryService(pool);

    await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 5,
      jumlah_ekor: 10,
      keterangan: 'Stok awal uji konkurensi',
    });

    const outcomes = await Promise.allSettled([
      service.recordMovement(adminId, {
        jenis: 'kematian',
        berat_kg: 3,
        jumlah_ekor: 6,
        keterangan: 'Kematian A',
      }),
      service.recordMovement(adminId, {
        jenis: 'kematian',
        berat_kg: 3,
        jumlah_ekor: 6,
        keterangan: 'Kematian B',
      }),
    ]);

    const fulfilled = outcomes.filter((item) => item.status === 'fulfilled');
    const rejected = outcomes.filter((item) => item.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = rejected[0]!.reason as HttpError;
    expect(err).toBeInstanceOf(HttpError);
    expect(err.status).toBe(409);
    expect(err.code).toBe('INSUFFICIENT_INVENTORY');

    const listed = await service.listMovements({
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(listed.mutasi_stok).toHaveLength(2);
    expect(listed.mutasi_stok[0]).toMatchObject({
      jenis: 'kematian',
      saldo_kg: 2,
      saldo_ekor: 4,
    });
  });

  it('filters movements by jenis and Asia/Jakarta date range with pagination', async () => {
    const service = createInventoryService(pool);

    const m1 = await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 20,
      jumlah_ekor: 50,
      keterangan: 'Hari sebelumnya',
    });
    const m2 = await service.recordMovement(adminId, {
      jenis: 'kematian',
      berat_kg: 1,
      jumlah_ekor: 2,
      keterangan: 'Tengah malam WIB',
    });

    await pool.query(
      'UPDATE inventory_movements SET waktu = $2 WHERE id = $1',
      [m1.mutasi.id, '2026-11-23T16:30:00.000Z'],
    );
    await pool.query(
      'UPDATE inventory_movements SET waktu = $2 WHERE id = $1',
      [m2.mutasi.id, '2026-11-23T18:00:00.000Z'],
    );

    const nov24 = await service.listMovements({
      tanggal_mulai: '2026-11-24',
      tanggal_akhir: '2026-11-24',
      halaman: 1,
      batas: 10,
      semua: false,
    });
    expect(nov24.paginasi.total).toBe(1);
    expect(nov24.mutasi_stok[0]?.id).toBe(m2.mutasi.id);

    const onlyRestock = await service.listMovements({
      jenis: 'masuk',
      halaman: 1,
      batas: 1,
      semua: false,
    });
    expect(onlyRestock.paginasi).toEqual({
      halaman: 1,
      batas: 1,
      total: 1,
      total_halaman: 1,
    });
    expect(onlyRestock.mutasi_stok[0]?.id).toBe(m1.mutasi.id);

    const allMovements = await service.listMovements({
      halaman: 1,
      batas: 1,
      semua: true,
    });
    expect(allMovements.mutasi_stok).toHaveLength(2);
  });

  it('rejects negative corrections below zero and missing product configurations', async () => {
    const service = createInventoryService(pool);

    await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 2,
      jumlah_ekor: 4,
      keterangan: 'Stok uji koreksi',
    });

    await expect(
      service.recordMovement(adminId, {
        jenis: 'koreksi',
        perubahan_kg: -2.5,
        perubahan_ekor: 0,
        keterangan: 'Koreksi melebihi stok',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
    });

    await pool.query('TRUNCATE inventory_movements, products CASCADE');

    await expect(
      service.recordMovement(adminId, {
        jenis: 'masuk',
        berat_kg: 1,
        jumlah_ekor: 2,
        keterangan: 'Tanpa produk',
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: 'PRODUCT_NOT_FOUND',
    });
  });

  it('validates id_referensi harvest existence and cumulative restock bounds for masuk', async () => {
    const harvestService = createHarvestService(pool);
    const service = createInventoryService(pool);

    const harvest = await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 50,
      berat_kg: 20,
      kolam: 'Kolam Budidaya 1',
      catatan: 'Panen uji batas sortir',
    });

    await expect(
      service.recordMovement(adminId, {
        jenis: 'masuk',
        berat_kg: 5,
        jumlah_ekor: 10,
        id_referensi: 'INVALID-REF',
        keterangan: 'Format salah',
      }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });

    await expect(
      service.recordMovement(adminId, {
        jenis: 'masuk',
        berat_kg: 5,
        jumlah_ekor: 10,
        id_referensi: 'PN999',
        keterangan: 'Panen tidak ada',
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: 'HARVEST_NOT_FOUND',
    });

    await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 15,
      jumlah_ekor: 40,
      id_referensi: harvest.panen.id_panen,
      keterangan: 'Sortir tahap 1',
    });

    await expect(
      service.recordMovement(adminId, {
        jenis: 'masuk',
        berat_kg: 6,
        jumlah_ekor: 5,
        id_referensi: harvest.panen.id_panen,
        keterangan: 'Melebihi berat panen',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'HARVEST_RESTOCK_EXCEEDED',
    });

    await service.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 5,
      jumlah_ekor: 10,
      id_referensi: harvest.panen.id_panen,
      keterangan: 'Sortir tahap 2 pas batas',
    });
  });
});
