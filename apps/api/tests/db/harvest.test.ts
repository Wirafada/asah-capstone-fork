import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { HttpError } from '../../src/middleware/error-handler.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
import { createHarvestService } from '../../src/services/harvest.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `harvest_test_${randomUUID().replaceAll('-', '')}`;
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
  await pool.query(
    'TRUNCATE harvests, inventory_movements, products, users CASCADE',
  );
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

describe('PostgreSQL harvest integration', () => {
  it('supports migration down/up and enforces harvests CHECK constraints', async () => {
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

    await expect(
      pool.query(
        `INSERT INTO harvests
         (id, tanggal_panen, jumlah_ekor, berat_kg, kolam, catatan, created_by, updated_by)
         VALUES ($1, '2026-11-24', 0, 10.00, 'Kolam Budidaya 1', '', $2, $2)`,
        [randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO harvests
         (id, tanggal_panen, jumlah_ekor, berat_kg, kolam, catatan, created_by, updated_by)
         VALUES ($1, '2026-11-24', 10, 0.00, 'Kolam Budidaya 1', '', $2, $2)`,
        [randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('creates, updates, filters, and deletes harvests without changing product stock or inventory movements', async () => {
    const productRepo = new ProductRepository(pool);
    const service = createHarvestService(pool);

    const beforeProduct = await productRepo.findPrimaryAdmin();
    expect(beforeProduct?.saldo_kg).toBe(0);
    expect(beforeProduct?.saldo_ekor).toBe(0);

    const createdA = await service.createHarvest(adminId, {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 100,
      berat_kg: 36.5,
      kolam: 'Kolam Budidaya 1',
      catatan: '80 ekor layak jual, 20 dikembalikan ke kolam budidaya',
    });
    expect(createdA.panen.id_panen).toMatch(/^PN\d{3,}$/);
    expect(createdA.panen.sumber_data).toBe('sistem');

    const createdB = await service.createHarvest(adminId, {
      tanggal_panen: '2026-11-20',
      jumlah_ekor: 90,
      berat_kg: 32.4,
      kolam: 'Kolam Budidaya 2',
      catatan: 'Sortir ukuran konsumsi',
    });
    await service.createHarvest(adminId, {
      tanggal_panen: '2026-10-15',
      jumlah_ekor: 50,
      berat_kg: 18.1,
      kolam: 'Kolam 100%_Uji',
      catatan: '',
    });

    const novList = await service.listHarvests({
      tanggal_mulai: '2026-11-01',
      tanggal_akhir: '2026-11-30',
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(novList.panen).toHaveLength(2);
    expect(novList.panen[0]?.id).toBe(createdA.panen.id);
    expect(novList.ringkasan).toEqual({
      total_berat_kg: 68.9,
      total_ekor: 190,
    });

    const wildcardPond = await service.listHarvests({
      kolam: '100%_Uji',
      halaman: 1,
      batas: 20,
      semua: false,
    });
    expect(wildcardPond.panen).toHaveLength(1);
    expect(wildcardPond.panen[0]?.kolam).toBe('Kolam 100%_Uji');

    const updated = await service.updateHarvest(createdB.panen.id, adminId, {
      tanggal_panen: '2026-11-21',
      jumlah_ekor: 92,
      berat_kg: 33.1,
      kolam: 'Kolam Budidaya 2',
      catatan: 'Koreksi hitung sortir',
    });
    expect(updated.panen.jumlah_ekor).toBe(92);
    expect(updated.panen.berat_kg).toBe(33.1);
    expect(updated.panen.diperbarui_oleh).toBe(adminId);
    expect(updated.panen.nama_pembaru).toBe('Pemilik');

    const clampedPage = await service.listHarvests({
      halaman: 99,
      batas: 20,
      semua: false,
    });
    expect(clampedPage.paginasi.halaman).toBe(1);
    expect(clampedPage.panen.length).toBeGreaterThan(0);

    await service.deleteHarvest(createdA.panen.id);

    await expect(
      service.updateHarvest(createdA.panen.id, adminId, {
        tanggal_panen: '2026-11-24',
        jumlah_ekor: 10,
        berat_kg: 4,
        kolam: '',
        catatan: '',
      }),
    ).rejects.toBeInstanceOf(HttpError);

    const afterProduct = await productRepo.findPrimaryAdmin();
    expect(afterProduct?.saldo_kg).toBe(0);
    expect(afterProduct?.saldo_ekor).toBe(0);

    const movementCount = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM inventory_movements',
    );
    expect(Number.parseInt(movementCount.rows[0]?.count ?? '0', 10)).toBe(0);
  });
});
