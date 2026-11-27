import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { HttpError } from '../../src/middleware/error-handler.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { createTransactionService } from '../../src/services/transaction.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `transaction_test_${randomUUID().replaceAll('-', '')}`;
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
    'TRUNCATE inventory_movements, transactions, products, users CASCADE',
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

describe('PostgreSQL transaction integration', () => {
  it('supports migration down/up and enforces transactions & inventory_movements constraints', async () => {
    // Pre-existing orphaned ledger rows do not block migration up/down while transactions is empty
    await migrate(pool, 'down', schema);
    await seedAdmin(pool, {
      ADMIN_NAME: 'Fathir',
      ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    const orphanAdmin = await pool.query<{ id: string }>(
      'SELECT id FROM users LIMIT 1',
    );
    await seedProduct(pool);
    const orphanProduct = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    await pool.query(
      `INSERT INTO inventory_movements
       (id, product_id, transaction_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
       VALUES ($1, $2, $3, 'sale', -1.00, -2, 0.00, 0, 'Pre-existing orphan', $4)`,
      [
        randomUUID(),
        orphanProduct.rows[0]!.id,
        randomUUID(),
        orphanAdmin.rows[0]!.id,
      ],
    );
    await migrate(pool, 'up', schema);
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    const productId = productRow.rows[0]!.id;
    adminId = orphanAdmin.rows[0]!.id;

    // Invalid voided row without void_reason / voided_at / voided_by
    await expect(
      pool.query(
        `INSERT INTO transactions
         (id, product_id, transaction_date, fish_count, weight_kg, price_per_kg_idr, cash_inflow_idr, pickup_method, status, created_by)
         VALUES ($1, $2, '2026-11-24', 5, 2.00, 45000, 90000, 'cod', 'voided', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    // Invalid sale movement without transaction_id
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, 'sale', -1.00, -2, 0.00, 0, '', $3)`,
        [randomUUID(), productId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    // Invalid sale movement referencing a non-existent transaction_id (NOT VALID still enforces new writes)
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, transaction_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, $3, 'sale', -2.00, -5, 0.00, 0, '', $4)`,
        [randomUUID(), productId, randomUUID(), adminId],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    // Enforces at most one movement per (transaction_id, reason)
    const txId = randomUUID();
    await pool.query(
      `INSERT INTO transactions
       (id, product_id, transaction_date, fish_count, weight_kg, price_per_kg_idr, cash_inflow_idr, pickup_method, status, created_by)
       VALUES ($1, $2, '2026-11-24', 5, 2.00, 45000, 90000, 'cod', 'completed', $3)`,
      [txId, productId, adminId],
    );
    await pool.query(
      `INSERT INTO inventory_movements
       (id, product_id, transaction_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
       VALUES ($1, $2, $3, 'sale', -2.00, -5, 0.00, 0, '', $4)`,
      [randomUUID(), productId, txId, adminId],
    );
    await expect(
      pool.query(
        `INSERT INTO inventory_movements
         (id, product_id, transaction_id, reason, delta_weight_kg, delta_fish_count, balance_weight_kg, balance_fish_count, notes, created_by)
         VALUES ($1, $2, $3, 'sale', -2.00, -5, 0.00, 0, '', $4)`,
        [randomUUID(), productId, txId, adminId],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    // Rollback refuses to orphan existing transaction ledger rows
    await expect(migrate(pool, 'down', schema)).rejects.toThrow();
  });

  it('creates a sale atomically, computes server cash_inflow_idr, and logs sale movement', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 26.9,
      fishCount: 73,
      notes: 'Sortir awal',
    });

    const result = await txService.createTransaction(adminId, {
      transactionDate: '2026-11-24',
      fishCount: 7,
      weightKg: 3.1,
      pricePerKgIdr: 45000,
      pickupMethod: 'cod',
      buyerName: 'Budi Santoso',
      notes: 'Dibersihkan',
    });

    expect(result.transaction).toMatchObject({
      fishCount: 7,
      weightKg: 3.1,
      pricePerKgIdr: 45000,
      cashInflowIdr: 139500,
      pickupMethod: 'cod',
      buyerName: 'Budi Santoso',
      status: 'completed',
    });
    expect(result.product).toMatchObject({
      availableWeightKg: 23.8,
      availableFishCount: 66,
    });
    expect(result.movement).toMatchObject({
      transactionId: result.transaction.id,
      reason: 'sale',
      deltaWeightKg: -3.1,
      deltaFishCount: -7,
      balanceWeightKg: 23.8,
      balanceFishCount: 66,
    });

    const roundingResult = await txService.createTransaction(adminId, {
      transactionDate: '2026-11-24',
      fishCount: 2,
      weightKg: 1.01,
      pricePerKgIdr: 333,
      pickupMethod: 'pickup_at_store',
      buyerName: '',
      notes: '',
    });
    expect(roundingResult.transaction.cashInflowIdr).toBe(336);

    // BigInt precision check where weightHundredths * pricePerKgIdr > Number.MAX_SAFE_INTEGER
    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 100000,
      fishCount: 1000,
      notes: 'Stok besar uji presisi',
    });
    const bigResult = await txService.createTransaction(adminId, {
      transactionDate: '2026-11-24',
      fishCount: 100,
      weightKg: 100000,
      pricePerKgIdr: 900000001,
      pickupMethod: 'cod',
      buyerName: '',
      notes: '',
    });
    expect(bigResult.transaction.cashInflowIdr).toBe(90000000100000);
  });

  it('rolls back completely when weight or fish count exceeds stock', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 5,
      fishCount: 10,
      notes: 'Stok terbatas',
    });

    await expect(
      txService.createTransaction(adminId, {
        transactionDate: '2026-11-24',
        fishCount: 5,
        weightKg: 6,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        buyerName: 'Siti',
        notes: '',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
      meta: { availableWeightKg: 5, availableFishCount: 10 },
    });

    await expect(
      txService.createTransaction(adminId, {
        transactionDate: '2026-11-24',
        fishCount: 11,
        weightKg: 4,
        pricePerKgIdr: 45000,
        pickupMethod: 'deliver',
        buyerName: 'Siti',
        notes: '',
      }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'INSUFFICIENT_INVENTORY',
    });

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      availableWeightKg: 5,
      availableFishCount: 10,
    });

    const txCount = await pool.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM transactions',
    );
    expect(txCount.rows[0]!.count).toBe('0');

    const movCount = await pool.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM inventory_movements WHERE reason = 'sale'",
    );
    expect(movCount.rows[0]!.count).toBe('0');
  });

  it('prevents negative stock under concurrent transaction writes', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 5,
      fishCount: 10,
      notes: 'Stok awal',
    });

    const outcomes = await Promise.allSettled([
      txService.createTransaction(adminId, {
        transactionDate: '2026-11-24',
        fishCount: 6,
        weightKg: 3,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        buyerName: 'Pembeli A',
        notes: '',
      }),
      txService.createTransaction(adminId, {
        transactionDate: '2026-11-24',
        fishCount: 6,
        weightKg: 3,
        pricePerKgIdr: 45000,
        pickupMethod: 'cod',
        buyerName: 'Pembeli B',
        notes: '',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter(
      (o): o is PromiseRejectedResult => o.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(HttpError);
    expect((rejected[0]!.reason as HttpError).code).toBe(
      'INSUFFICIENT_INVENTORY',
    );

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      availableWeightKg: 2,
      availableFishCount: 4,
    });
  });

  it('voids a transaction atomically, excludes it from summary, and prevents double-voiding', async () => {
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 26.9,
      fishCount: 73,
      notes: 'Stok awal',
    });

    const tx1 = await txService.createTransaction(adminId, {
      transactionDate: '2026-11-24',
      fishCount: 7,
      weightKg: 3.1,
      pricePerKgIdr: 45000,
      pickupMethod: 'cod',
      buyerName: 'Budi Santoso',
      notes: 'Dibersihkan',
    });

    const tx2 = await txService.createTransaction(adminId, {
      transactionDate: '2026-11-23',
      fishCount: 13,
      weightKg: 5.2,
      pricePerKgIdr: 45000,
      pickupMethod: 'deliver',
      buyerName: 'Warung Sari',
      notes: '',
    });

    const voidOutcomes = await Promise.allSettled([
      txService.voidTransaction(tx1.transaction.id, adminId, {
        voidReason: 'Salah timbang',
      }),
      txService.voidTransaction(tx1.transaction.id, adminId, {
        voidReason: 'Klik ganda',
      }),
    ]);

    const succeeded = voidOutcomes.filter((o) => o.status === 'fulfilled');
    const failed = voidOutcomes.filter(
      (o): o is PromiseRejectedResult => o.status === 'rejected',
    );
    expect(succeeded).toHaveLength(1);
    expect(failed).toHaveLength(1);
    expect((failed[0]!.reason as HttpError).code).toBe('ALREADY_VOIDED');

    const product = await new ProductRepository(pool).findPrimaryAdmin();
    expect(product).toMatchObject({
      availableWeightKg: 21.7,
      availableFishCount: 60,
    });

    const allList = await txService.listTransactions({
      page: 1,
      limit: 20,
    });
    expect(allList.pagination.total).toBe(2);
    expect(allList.summary).toEqual({
      completedCount: 1,
      totalCashInflowIdr: tx2.transaction.cashInflowIdr,
      totalSoldWeightKg: 5.2,
      totalSoldFishCount: 13,
    });

    const deliverOnly = await txService.listTransactions({
      pickupMethod: 'deliver',
      status: 'completed',
      page: 99,
      limit: 20,
    });
    expect(deliverOnly.pagination.page).toBe(1);
    expect(deliverOnly.transactions).toHaveLength(1);
    expect(deliverOnly.transactions[0]!.id).toBe(tx2.transaction.id);

    const voidedOnly = await txService.listTransactions({
      status: 'voided',
      page: 1,
      limit: 20,
    });
    expect(voidedOnly.transactions).toHaveLength(1);
    expect(voidedOnly.summary).toEqual({
      completedCount: 0,
      totalCashInflowIdr: 0,
      totalSoldWeightKg: 0,
      totalSoldFishCount: 0,
    });

    const nov23Only = await txService.listTransactions({
      dateFrom: '2026-11-23',
      dateTo: '2026-11-23',
      page: 1,
      limit: 20,
    });
    expect(nov23Only.transactions).toHaveLength(1);
    expect(nov23Only.transactions[0]!.id).toBe(tx2.transaction.id);

    await expect(
      txService.voidTransaction(randomUUID(), adminId, {
        voidReason: 'Tidak ada',
      }),
    ).rejects.toMatchObject({
      status: 404,
      code: 'TRANSACTION_NOT_FOUND',
    });
  });
});
