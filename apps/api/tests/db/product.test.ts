import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { migrate } from '../../src/db/migrate.js';
import { ProductRepository } from '../../src/repositories/product.repository.js';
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
  await pool.query(
    'TRUNCATE inventory_movements, transactions, harvests, products, users CASCADE',
  );
});

afterAll(async () => {
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL products & business code sequences integration', () => {
  it('supports migration down/up and idempotent product seeding from produk_toko.csv', async () => {
    await migrate(pool, 'down', schema);
    await migrate(pool, 'up', schema);

    expect(await seedProduct(pool)).toBe(true);
    expect(await seedProduct(pool)).toBe(false);

    const repo = new ProductRepository(pool);
    const admin = await repo.findPrimaryAdmin();
    expect(admin).toMatchObject({
      slug: 'gurame-segar',
      nama_produk: 'Ikan Gurame Segar',
      harga_per_kg_rp: 47500,
      rata_ikan_per_kg: 3.9,
      minimal_pemesanan_kg: 1,
      batas_stok_menipis_kg: 10,
      saldo_kg: 0,
      saldo_ekor: 0,
      nomor_whatsapp: '6281234567890',
      alamat: 'Kabupaten Jombang, Jawa Timur',
      tanggal_update: '2026-12-23',
      sumber_data: 'sintetis',
    });

    const pub = await repo.findActivePublic();
    expect(pub).toMatchObject({
      nama_produk: 'Ikan Gurame Segar',
      harga_per_kg_rp: 47500,
      rata_ikan_per_kg: 3.9,
      minimal_pemesanan_kg: 1,
      saldo_kg: 0,
      nomor_whatsapp: '6281234567890',
      sumber_data: 'sintetis',
    });
  });

  it('enforces database CHECK constraints on prices, stock, and WhatsApp numbers', async () => {
    await seedProduct(pool);
    await expect(
      pool.query('UPDATE products SET harga_per_kg_rp = 0'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query('UPDATE products SET saldo_kg = -1'),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      pool.query("UPDATE products SET nomor_whatsapp = '081234567890'"),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('updates product settings without mutating stock fields and marks sumber_data as sistem', async () => {
    await seedProduct(pool);
    await pool.query('UPDATE products SET saldo_kg = 26.90, saldo_ekor = 73');
    const repo = new ProductRepository(pool);
    const updated = await repo.updatePrimary({
      nama_produk: 'Gurame Kolam Air Deras',
      deskripsi: 'Segar siap antar.',
      harga_per_kg_rp: 50000,
      rata_ikan_per_kg: 3,
      minimal_pemesanan_kg: 2,
      batas_stok_menipis_kg: 15,
      url_foto: 'https://example.com/gurame.jpg',
      nomor_whatsapp: '6281999888777',
      alamat: 'Jombang',
      jam_operasional: '08.00-16.00',
    });
    expect(updated).toMatchObject({
      nama_produk: 'Gurame Kolam Air Deras',
      harga_per_kg_rp: 50000,
      saldo_kg: 26.9,
      saldo_ekor: 73,
      url_foto: 'https://example.com/gurame.jpg',
      sumber_data: 'sistem',
      ref_sumber: '',
    });
  });

  it('advances sequential business codes without truncating at >= 1000 / 10000', async () => {
    await seedAdmin(pool, {
      ADMIN_NAME: 'Pemilik',
      ADMIN_EMAIL: 'pemilik@example.test',
      ADMIN_PASSWORD: 'correct horse battery staple',
    });
    await seedProduct(pool);
    const adminRow = await pool.query<{ id: string }>(
      'SELECT id FROM users LIMIT 1',
    );
    const adminId = adminRow.rows[0]!.id;

    const harvestService = createHarvestService(pool);
    const inventoryService = createInventoryService(pool);
    const txService = createTransactionService(pool);

    const h1 = await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 50,
      berat_kg: 20,
      kolam: 'Kolam 1',
      catatan: '',
    });
    expect(h1.panen.id_panen).toBe('PN001');

    const m1 = await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 20,
      jumlah_ekor: 50,
      id_referensi: h1.panen.id_panen,
      keterangan: '',
    });
    expect(m1.mutasi.id_mutasi).toBe('MS0001');

    const tx1 = await txService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 5,
      berat_kg: 2,
      harga_per_kg_rp: 47500,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Budi',
      catatan: '',
    });
    expect(tx1.transaksi.id_transaksi).toBe('TRX0001');

    const largeCodes = await pool.query<{
      panen_1000: string;
      tx_10000: string;
      mutasi_10000: string;
    }>(`
      SELECT
        format_business_code('PN', 1000, 3) AS panen_1000,
        format_business_code('TRX', 10000, 4) AS tx_10000,
        format_business_code('MS', 10000, 4) AS mutasi_10000
    `);
    expect(largeCodes.rows[0]).toEqual({
      panen_1000: 'PN1000',
      tx_10000: 'TRX10000',
      mutasi_10000: 'MS10000',
    });
  });
});
