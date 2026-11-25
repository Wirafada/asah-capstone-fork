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
    ADMIN_NAME: 'Fathir',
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
      ADMIN_NAME: 'Fathir',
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
         (id, harvest_date, fish_count, weight_kg, pond_location, notes, created_by, updated_by)
         VALUES ($1, '2026-11-24', 0, 10.00, 'Kolam A1', '', $2, $2)`,
        [randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO harvests
         (id, harvest_date, fish_count, weight_kg, pond_location, notes, created_by, updated_by)
         VALUES ($1, '2026-11-24', 10, 0.00, 'Kolam A1', '', $2, $2)`,
        [randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('creates, updates, filters, and deletes harvests without changing product stock or inventory movements', async () => {
    const productRepo = new ProductRepository(pool);
    const service = createHarvestService(pool);

    const beforeProduct = await productRepo.findPrimaryAdmin();
    expect(beforeProduct?.availableWeightKg).toBe(0);
    expect(beforeProduct?.availableFishCount).toBe(0);

    const createdA = await service.createHarvest(adminId, {
      harvestDate: '2026-11-24',
      fishCount: 100,
      weightKg: 36.5,
      pondLocation: 'Kolam A1',
      notes: '80 ekor siap jual; 20 dikembalikan',
    });
    const createdB = await service.createHarvest(adminId, {
      harvestDate: '2026-11-20',
      fishCount: 90,
      weightKg: 32.4,
      pondLocation: 'Kolam B2',
      notes: 'Sortir ukuran konsumsi',
    });
    await service.createHarvest(adminId, {
      harvestDate: '2026-10-15',
      fishCount: 50,
      weightKg: 18.1,
      pondLocation: 'Kolam 100%_Uji',
      notes: '',
    });

    const novList = await service.listHarvests({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
      page: 1,
      limit: 20,
    });
    expect(novList.harvests).toHaveLength(2);
    expect(novList.harvests[0]?.id).toBe(createdA.harvest.id);
    expect(novList.summary).toEqual({
      totalHarvestedWeightKg: 68.9,
      totalHarvestedFishCount: 190,
    });

    const wildcardPond = await service.listHarvests({
      pondLocation: '100%_Uji',
      page: 1,
      limit: 20,
    });
    expect(wildcardPond.harvests).toHaveLength(1);
    expect(wildcardPond.harvests[0]?.pondLocation).toBe('Kolam 100%_Uji');

    const updated = await service.updateHarvest(createdB.harvest.id, adminId, {
      harvestDate: '2026-11-21',
      fishCount: 92,
      weightKg: 33.1,
      pondLocation: 'Kolam B2',
      notes: 'Koreksi hitung sortir',
    });
    expect(updated.harvest.fishCount).toBe(92);
    expect(updated.harvest.weightKg).toBe(33.1);
    expect(updated.harvest.updatedBy).toBe(adminId);
    expect(updated.harvest.updatedByName).toBe('Fathir');

    const clampedPage = await service.listHarvests({
      page: 99,
      limit: 20,
    });
    expect(clampedPage.pagination.page).toBe(1);
    expect(clampedPage.harvests.length).toBeGreaterThan(0);

    await service.deleteHarvest(createdA.harvest.id);

    await expect(
      service.updateHarvest(createdA.harvest.id, adminId, {
        harvestDate: '2026-11-24',
        fishCount: 10,
        weightKg: 4,
        pondLocation: '',
        notes: '',
      }),
    ).rejects.toBeInstanceOf(HttpError);

    const afterProduct = await productRepo.findPrimaryAdmin();
    expect(afterProduct?.availableWeightKg).toBe(0);
    expect(afterProduct?.availableFishCount).toBe(0);

    const movementCount = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM inventory_movements',
    );
    expect(Number.parseInt(movementCount.rows[0]?.count ?? '0', 10)).toBe(0);
  });
});
