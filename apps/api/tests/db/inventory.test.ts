import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { HttpError } from '../../src/middleware/error-handler.js';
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

describe('PostgreSQL inventory integration', () => {
  it('supports migration down/up and enforces inventory_movements CHECK constraints', async () => {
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

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    const productId = productRow.rows[0]!.id;

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, 'restock', -1.00, 5, 1.00, 5, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, 'correction', 0.00, 0, 1.00, 5, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, 'mortality', -1.00, -2, -1.00, 0, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('records restock, mortality, and correction atomically with accurate balance snapshots', async () => {
    const service = createInventoryService(pool);

    const restock = await service.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 30,
      fishCount: 80,
      notes: 'Sortir Kolam A1',
    });
    expect(restock.product).toMatchObject({
      availableWeightKg: 30,
      availableFishCount: 80,
    });
    expect(restock.movement).toMatchObject({
      reason: 'restock',
      deltaWeightKg: 30,
      deltaFishCount: 80,
      balanceWeightKg: 30,
      balanceFishCount: 80,
      createdByName: 'Fathir',
    });

    const correction = await service.recordMovement(adminId, {
      reason: 'correction',
      deltaWeightKg: -0.3,
      deltaFishCount: 0,
      notes: 'Susut bobot',
    });
    expect(correction.product).toMatchObject({
      availableWeightKg: 29.7,
      availableFishCount: 80,
    });

    const mortality = await service.recordMovement(adminId, {
      reason: 'mortality',
      weightKg: 0.5,
      fishCount: 2,
      notes: 'Kolam jual',
    });
    expect(mortality.product).toMatchObject({
      availableWeightKg: 29.2,
      availableFishCount: 78,
    });
    expect(mortality.movement).toMatchObject({
      deltaWeightKg: -0.5,
      deltaFishCount: -2,
      balanceWeightKg: 29.2,
      balanceFishCount: 78,
    });
  });

  it('prevents negative inventory under concurrent mortality deductions', async () => {
    const service = createInventoryService(pool);

    await service.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 5,
      fishCount: 10,
      notes: 'Stok awal uji konkurensi',
    });

    const outcomes = await Promise.allSettled([
      service.recordMovement(adminId, {
        reason: 'mortality',
        weightKg: 3,
        fishCount: 6,
        notes: 'Kematian A',
      }),
      service.recordMovement(adminId, {
        reason: 'mortality',
        weightKg: 3,
        fishCount: 6,
        notes: 'Kematian B',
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

    const listed = await service.listMovements({ page: 1, limit: 20 });
    expect(listed.movements).toHaveLength(2);
    expect(listed.movements[0]).toMatchObject({
      reason: 'mortality',
      balanceWeightKg: 2,
      balanceFishCount: 4,
    });
  });

  it('filters movements by reason and Asia/Jakarta date range with pagination', async () => {
    const service = createInventoryService(pool);

    const m1 = await service.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 20,
      fishCount: 50,
      notes: 'Hari sebelumnya',
    });
    const m2 = await service.recordMovement(adminId, {
      reason: 'mortality',
      weightKg: 1,
      fishCount: 2,
      notes: 'Tengah malam WIB',
    });

    // 2026-11-23 18:00:00Z == 2026-11-24 01:00:00 WIB (Asia/Jakarta)
    await pool.query(
      'UPDATE inventory_movements SET created_at = $2 WHERE id = $1',
      [m1.movement.id, '2026-11-23T16:30:00.000Z'], // 2026-11-23 23:30 WIB
    );
    await pool.query(
      'UPDATE inventory_movements SET created_at = $2 WHERE id = $1',
      [m2.movement.id, '2026-11-23T18:00:00.000Z'], // 2026-11-24 01:00 WIB
    );

    const nov24 = await service.listMovements({
      dateFrom: '2026-11-24',
      dateTo: '2026-11-24',
      page: 1,
      limit: 10,
    });
    expect(nov24.pagination.total).toBe(1);
    expect(nov24.movements[0]?.id).toBe(m2.movement.id);

    const onlyRestock = await service.listMovements({
      reason: 'restock',
      page: 1,
      limit: 1,
    });
    expect(onlyRestock.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
    });
    expect(onlyRestock.movements[0]?.id).toBe(m1.movement.id);
  });

  it('rejects negative corrections below zero and missing product configurations', async () => {
    const service = createInventoryService(pool);

    await service.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 2,
      fishCount: 4,
      notes: 'Stok uji koreksi',
    });

    await expect(
      service.recordMovement(adminId, {
        reason: 'correction',
        deltaWeightKg: -2.5,
        deltaFishCount: 0,
        notes: 'Koreksi melebihi stok',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
    });

    await pool.query('TRUNCATE inventory_movements, products CASCADE');

    await expect(
      service.recordMovement(adminId, {
        reason: 'restock',
        weightKg: 1,
        fishCount: 2,
        notes: 'Tanpa produk',
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: 'PRODUCT_NOT_FOUND',
    });
  });
});
