import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
import { seedProduct } from '../../src/services/seed-product.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

const schema = `product_test_${randomUUID().replaceAll('-', '')}`;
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

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});

beforeEach(async () => {
  await pool.query('TRUNCATE products CASCADE');
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL products integration', () => {
  it('supports migration down/up and idempotent product seeding', async () => {
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);

    expect(await seedProduct(pool)).toBe(true);
    expect(await seedProduct(pool)).toBe(false);

    const repo = new ProductRepository(pool);
    const admin = await repo.findPrimaryAdmin();
    expect(admin).toMatchObject({
      slug: 'gurame-segar',
      name: 'Ikan Gurame Segar',
      pricePerKgIdr: 45000,
      avgFishPerKg: 2.5,
      minOrderKg: 1,
      lowStockThresholdKg: 10,
      availableWeightKg: 0,
      availableFishCount: 0,
      whatsappNumber: '6281234567890',
    });
  });

  it('enforces database CHECK constraints on prices, stock, and WhatsApp numbers', async () => {
    await seedProduct(pool);
    await expect(
      pool.query('UPDATE products SET price_per_kg_idr = 0'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE products SET available_weight_kg = -1'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query("UPDATE products SET whatsapp_number = '081234567890'"),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('updates product settings without mutating stock fields', async () => {
    await seedProduct(pool);
    await pool.query(
      'UPDATE products SET available_weight_kg = 26.90, available_fish_count = 73',
    );
    const repo = new ProductRepository(pool);
    const updated = await repo.updatePrimary({
      name: 'Gurame Kolam Air Deras',
      description: 'Segar siap antar.',
      pricePerKgIdr: 50000,
      avgFishPerKg: 3,
      minOrderKg: 2,
      lowStockThresholdKg: 15,
      imageUrl: 'https://example.com/gurame.jpg',
      whatsappNumber: '6281999888777',
      storeAddress: 'Bogor',
      operatingHours: '08.00-16.00',
    });
    expect(updated).toMatchObject({
      name: 'Gurame Kolam Air Deras',
      pricePerKgIdr: 50000,
      availableWeightKg: 26.9,
      availableFishCount: 73,
      imageUrl: 'https://example.com/gurame.jpg',
    });
  });
});
