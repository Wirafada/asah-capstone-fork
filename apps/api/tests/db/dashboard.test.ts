import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { createDashboardService } from '../../src/services/dashboard.service.js';
import { UTF8_BOM } from '../../src/services/csv.js';
import { createExportService } from '../../src/services/export.service.js';
import { createHarvestService } from '../../src/services/harvest.service.js';
import { createInventoryService } from '../../src/services/inventory.service.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { createTransactionService } from '../../src/services/transaction.service.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `dashboard_test_${randomUUID().replaceAll('-', '')}`;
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
    'TRUNCATE harvests, inventory_movements, transactions, products, users CASCADE',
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

describe('PostgreSQL dashboard KPIs & CSV exports integration', () => {
  it('excludes voided transactions, computes mortality loss and harvest vs restock accurately, and buckets long ranges', async () => {
    const inventoryService = createInventoryService(pool);
    const harvestService = createHarvestService(pool);
    const transactionService = createTransactionService(pool);
    const dashboardService = createDashboardService(pool);

    // 1. Log pond harvests (decoupled from stock)
    await harvestService.createHarvest(adminId, {
      harvestDate: '2026-11-18',
      fishCount: 120,
      weightKg: 45.0,
      pondLocation: 'Kolam A1',
      notes: 'Panen pagi',
    });
    await harvestService.createHarvest(adminId, {
      harvestDate: '2026-11-20',
      fishCount: 80,
      weightKg: 30.0,
      pondLocation: 'Kolam B2',
      notes: 'Panen sore',
    });

    // 2. Restock 50 kg / 130 ekor (2026-11-19 01:00 WIB = 2026-11-18 18:00 UTC)
    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 50,
      fishCount: 130,
      notes: 'Sortir Kolam A1',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET created_at = '2026-11-18T18:00:00.000Z'::timestamptz
       WHERE reason = 'restock'`,
    );

    // 3. Completed sales + 1 voided sale
    await transactionService.createTransaction(adminId, {
      transactionDate: '2026-11-19',
      fishCount: 10,
      weightKg: 4.0,
      pricePerKgIdr: 45000,
      pickupMethod: 'pickup_at_store',
      buyerName: 'Siti',
      notes: '',
    });
    await transactionService.createTransaction(adminId, {
      transactionDate: '2026-11-20',
      fishCount: 15,
      weightKg: 6.0,
      pricePerKgIdr: 50000,
      pickupMethod: 'cod',
      buyerName: 'Budi',
      notes: '',
    });
    const mistaken = await transactionService.createTransaction(adminId, {
      transactionDate: '2026-11-20',
      fishCount: 5,
      weightKg: 2.0,
      pricePerKgIdr: 45000,
      pickupMethod: 'deliver',
      buyerName: 'Salah',
      notes: '',
    });
    await transactionService.voidTransaction(mistaken.transaction.id, adminId, {
      voidReason: 'Salah input berat',
    });

    // 4. Mortality inside Asia/Jakarta window (2026-11-20 00:30 WIB = 2026-11-19 17:30 UTC)
    // and one outside window (2026-11-17 23:30 WIB = 2026-11-17 16:30 UTC)
    const mortIn = await inventoryService.recordMovement(adminId, {
      reason: 'mortality',
      weightKg: 1.5,
      fishCount: 4,
      notes: 'Kolam jual',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET created_at = '2026-11-19T17:30:00.000Z'::timestamptz
       WHERE id = $1`,
      [mortIn.movement.id],
    );
    const mortOut = await inventoryService.recordMovement(adminId, {
      reason: 'mortality',
      weightKg: 1.0,
      fishCount: 2,
      notes: 'Luar periode',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET created_at = '2026-11-17T16:30:00.000Z'::timestamptz
       WHERE id = $1`,
      [mortOut.movement.id],
    );

    const summary = await dashboardService.getSummary({
      dateFrom: '2026-11-18',
      dateTo: '2026-11-24',
    });

    expect(summary.period.seriesGranularity).toBe('day');
    expect(summary.sales.completedCount).toBe(2);
    expect(summary.sales.totalCashInflowIdr).toBe(180000 + 300000);
    expect(summary.sales.totalSoldWeightKg).toBe(10);
    expect(summary.sales.totalSoldFishCount).toBe(25);
    expect(summary.sales.avgRealizedPricePerKgIdr).toBe(48000);
    expect(summary.sales.cashInflowSeries).toHaveLength(7);
    expect(
      summary.sales.cashInflowSeries.find((p) => p.key === '2026-11-19')
        ?.cashInflowIdr,
    ).toBe(180000);
    expect(
      summary.sales.cashInflowSeries.find((p) => p.key === '2026-11-20')
        ?.cashInflowIdr,
    ).toBe(300000);

    const pickupPctSum = summary.sales.pickupBreakdown.reduce(
      (sum, item) => sum + item.percentage,
      0,
    );
    expect(pickupPctSum).toBe(100);
    expect(
      summary.sales.pickupBreakdown.find((p) => p.pickupMethod === 'deliver')
        ?.count,
    ).toBe(0);

    // Only mortIn (1.5 kg * default 45000 = 67500) falls in 2026-11-18..2026-11-24 WIB
    expect(summary.mortality).toEqual({
      eventCount: 1,
      mortalityWeightKg: 1.5,
      mortalityFishCount: 4,
      estimatedMortalityLossIdr: 67500,
    });

    expect(summary.harvestVsRestock).toEqual({
      harvestedWeightKg: 75,
      harvestedFishCount: 200,
      restockedWeightKg: 50,
      restockedFishCount: 130,
    });

    // Weekly grouping (> 14 days, <= 90 days)
    const weekly = await dashboardService.getSummary({
      dateFrom: '2026-10-25',
      dateTo: '2026-11-24',
    });
    expect(weekly.period.seriesGranularity).toBe('week');
    expect(weekly.sales.cashInflowSeries.length).toBe(5);

    // Monthly grouping (> 90 days)
    const monthly = await dashboardService.getSummary({
      dateFrom: '2026-08-01',
      dateTo: '2026-11-24',
    });
    expect(monthly.period.seriesGranularity).toBe('month');
    expect(monthly.sales.cashInflowSeries.length).toBe(4);

    // Guardrail: reject > 5-year range even if only dateFrom is provided
    await expect(
      dashboardService.getSummary({
        dateFrom: '2015-01-01',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('streams transactions, harvests, and movements CSV across batches with UTF-8 BOM, formula escaping, and filter parity', async () => {
    async function collectCsv(stream: { chunks: AsyncIterable<string> }) {
      let text = '';
      const chunkList: string[] = [];
      for await (const chunk of stream.chunks) {
        chunkList.push(chunk);
        text += chunk;
      }
      return { text, chunkList };
    }

    const inventoryService = createInventoryService(pool);
    const harvestService = createHarvestService(pool);
    const transactionService = createTransactionService(pool);
    const exportService = createExportService(pool);

    await inventoryService.recordMovement(adminId, {
      reason: 'restock',
      weightKg: 25,
      fishCount: 60,
      notes: '=SUM(A1:A5)',
    });

    await harvestService.createHarvest(adminId, {
      harvestDate: '2026-11-24',
      fishCount: 40,
      weightKg: 16.0,
      pondLocation: 'Kolam A1',
      notes: '@IMPORTXML("x")',
    });

    const tx = await transactionService.createTransaction(adminId, {
      transactionDate: '2026-11-24',
      fishCount: 5,
      weightKg: 2.5,
      pricePerKgIdr: 45000,
      pickupMethod: 'cod',
      buyerName: '+Budi',
      notes: 'Normal note',
    });

    const txCsv = await collectCsv(
      await exportService.exportTransactionsCsv({
        dateFrom: '2026-11-24',
        dateTo: '2026-11-24',
        pickupMethod: 'cod',
      }),
    );
    expect(txCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(txCsv.text).toContain("'+Budi");
    expect(txCsv.text).toContain(',112500,COD,');

    const harvestCsv = await collectCsv(
      await exportService.exportHarvestsCsv({
        pondLocation: 'kolam a1',
      }),
    );
    expect(harvestCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(harvestCsv.text).toContain(`"'@IMPORTXML(""x"")"`);

    // batchSize = 1 proves cursor streaming yields header + per-batch chunks
    const movementsCsv = await collectCsv(
      await exportService.exportInventoryMovementsCsv({}, 1),
    );
    expect(movementsCsv.chunkList.length).toBeGreaterThanOrEqual(3);
    expect(movementsCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(movementsCsv.text).toContain("'=SUM(A1:A5)");
    // Numeric negative delta from sale stays unprefixed (-2.50, -5)
    expect(movementsCsv.text).toContain(',-2.50,-5,');
    expect(movementsCsv.text).toContain(tx.transaction.id);
  });
});
