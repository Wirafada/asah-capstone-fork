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

describe('PostgreSQL dashboard KPIs & CSV exports integration', () => {
  it('excludes dibatalkan transactions, computes mortality loss and harvest vs masuk accurately, and buckets long ranges', async () => {
    const inventoryService = createInventoryService(pool);
    const harvestService = createHarvestService(pool);
    const transactionService = createTransactionService(pool);
    const dashboardService = createDashboardService(pool);

    // 1. Log pond harvests (decoupled from stock)
    await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-18',
      jumlah_ekor: 120,
      berat_kg: 45.0,
      kolam: 'Kolam Budidaya 1',
      catatan: 'Panen pagi',
    });
    await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-20',
      jumlah_ekor: 80,
      berat_kg: 30.0,
      kolam: 'Kolam Budidaya 2',
      catatan: 'Panen sore',
    });

    // 2. Restock 50 kg / 130 ekor across PN001 (30/80) + PN002 (20/50)
    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 30,
      jumlah_ekor: 80,
      id_referensi: 'PN001',
      keterangan: 'Sortir Kolam Budidaya 1',
    });
    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 20,
      jumlah_ekor: 50,
      id_referensi: 'PN002',
      keterangan: 'Sortir Kolam Budidaya 2',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET waktu = '2026-11-18T18:00:00.000Z'::timestamptz
       WHERE jenis = 'masuk'`,
    );

    // 3. Completed sales + 1 voided sale
    await transactionService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-19',
      jumlah_ekor: 10,
      berat_kg: 4.0,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'lokasi',
      nama_pembeli: 'Siti',
      catatan: '',
    });
    await transactionService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-20',
      jumlah_ekor: 15,
      berat_kg: 6.0,
      harga_per_kg_rp: 50000,
      metode_pengambilan: 'cod',
      nama_pembeli: 'Budi',
      catatan: '',
    });
    const mistaken = await transactionService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-20',
      jumlah_ekor: 5,
      berat_kg: 2.0,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'antar',
      nama_pembeli: 'Salah',
      catatan: '',
    });
    await transactionService.voidTransaction(mistaken.transaksi.id, adminId, {
      alasan_pembatalan: 'Salah input berat',
    });

    // 4. Mortality inside Asia/Jakarta window (2026-11-20 00:30 WIB = 2026-11-19 17:30 UTC)
    const mortIn = await inventoryService.recordMovement(adminId, {
      jenis: 'kematian',
      berat_kg: 1.5,
      jumlah_ekor: 4,
      keterangan: 'Kolam jual',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET waktu = '2026-11-19T17:30:00.000Z'::timestamptz
       WHERE id = $1`,
      [mortIn.mutasi.id],
    );
    const mortOut = await inventoryService.recordMovement(adminId, {
      jenis: 'kematian',
      berat_kg: 1.0,
      jumlah_ekor: 2,
      keterangan: 'Luar periode',
    });
    await pool.query(
      `UPDATE inventory_movements
       SET waktu = '2026-11-17T16:30:00.000Z'::timestamptz
       WHERE id = $1`,
      [mortOut.mutasi.id],
    );

    const summary = await dashboardService.getSummary({
      tanggal_mulai: '2026-11-18',
      tanggal_akhir: '2026-11-24',
    });

    expect(summary.periode.granularitas_seri).toBe('hari');
    expect(summary.penjualan.jumlah_selesai).toBe(2);
    expect(summary.penjualan.total_rp).toBe(180000 + 300000);
    expect(summary.penjualan.total_berat_kg).toBe(10);
    expect(summary.penjualan.total_ekor).toBe(25);
    expect(summary.penjualan.rata_harga_per_kg_rp).toBe(48000);
    expect(summary.penjualan.seri_kas_masuk).toHaveLength(7);
    expect(
      summary.penjualan.seri_kas_masuk.find((p) => p.kunci === '2026-11-19')
        ?.total_rp,
    ).toBe(180000);
    expect(
      summary.penjualan.seri_kas_masuk.find((p) => p.kunci === '2026-11-20')
        ?.total_rp,
    ).toBe(300000);

    const pickupPctSum = summary.penjualan.rincian_metode_pengambilan.reduce(
      (sum, item) => sum + item.persentase,
      0,
    );
    expect(pickupPctSum).toBe(100);
    expect(
      summary.penjualan.rincian_metode_pengambilan.find(
        (p) => p.metode_pengambilan === 'antar',
      )?.jumlah,
    ).toBe(0);

    // Only mortIn (1.5 kg * default 47500 = 71250) falls in 2026-11-18..2026-11-24 WIB
    expect(summary.kematian).toEqual({
      jumlah_kejadian: 1,
      berat_kg: 1.5,
      jumlah_ekor: 4,
      estimasi_kerugian_rp: 71250,
    });

    expect(summary.panen_vs_stok_masuk).toEqual({
      panen_berat_kg: 75,
      panen_ekor: 200,
      masuk_berat_kg: 50,
      masuk_ekor: 130,
    });

    const weekly = await dashboardService.getSummary({
      tanggal_mulai: '2026-10-25',
      tanggal_akhir: '2026-11-24',
    });
    expect(weekly.periode.granularitas_seri).toBe('minggu');
    expect(weekly.penjualan.seri_kas_masuk.length).toBe(5);

    const monthly = await dashboardService.getSummary({
      tanggal_mulai: '2026-08-01',
      tanggal_akhir: '2026-11-24',
    });
    expect(monthly.periode.granularitas_seri).toBe('bulan');
    expect(monthly.penjualan.seri_kas_masuk.length).toBe(4);

    await expect(
      dashboardService.getSummary({
        tanggal_mulai: '1969-12-31',
        tanggal_akhir: '1970-01-05',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

    await expect(
      dashboardService.getSummary({
        tanggal_mulai: '2015-01-01',
      }),
    ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });

  it('streams transactions, harvests, and movements CSV matching aligned CSV columns, UTF-8 BOM, formula escaping, and filter parity', async () => {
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

    const harvest = await harvestService.createHarvest(adminId, {
      tanggal_panen: '2026-11-24',
      jumlah_ekor: 70,
      berat_kg: 30.0,
      kolam: 'Kolam Budidaya 1',
      catatan: '@IMPORTXML("x")',
    });

    await inventoryService.recordMovement(adminId, {
      jenis: 'masuk',
      berat_kg: 25,
      jumlah_ekor: 60,
      id_referensi: harvest.panen.id_panen,
      keterangan: '=SUM(A1:A5)',
    });

    const tx = await transactionService.createTransaction(adminId, {
      tanggal_transaksi: '2026-11-24',
      jumlah_ekor: 5,
      berat_kg: 2.5,
      harga_per_kg_rp: 45000,
      metode_pengambilan: 'cod',
      nama_pembeli: '+Budi',
      catatan: 'Normal note',
    });

    const txCsv = await collectCsv(
      await exportService.exportTransactionsCsv({
        tanggal_mulai: '2026-11-24',
        tanggal_akhir: '2026-11-24',
        metode_pengambilan: 'cod',
      }),
    );
    expect(txCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(txCsv.text).toContain(
      'id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data',
    );
    expect(txCsv.text).toContain(tx.transaksi.id_transaksi);
    expect(txCsv.text).toContain("'+Budi");
    expect(txCsv.text).toContain(',112500,cod,selesai,');
    expect(txCsv.text).toContain(',sistem');

    const harvestCsv = await collectCsv(
      await exportService.exportHarvestsCsv({
        kolam: 'kolam budidaya 1',
      }),
    );
    expect(harvestCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(harvestCsv.text).toContain(
      'id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data',
    );
    expect(harvestCsv.text).toContain(`"'@IMPORTXML(""x"")"`);

    const productRow = await pool.query<{ id: string }>(
      'SELECT id FROM products LIMIT 1',
    );
    await pool.query(
      `INSERT INTO inventory_movements
       (id, product_id, id_referensi, jenis, perubahan_kg, perubahan_ekor, saldo_kg, saldo_ekor, keterangan, created_by, admin, sumber_data)
       VALUES ($1, $2, '=HYPERLINK("http://evil.example","click")', 'masuk', 5.00, 10, 27.50, 65, 'Uji sanitasi referensi', $3, 'Pemilik', 'sistem')`,
      [randomUUID(), productRow.rows[0]!.id, adminId],
    );

    const movementsCsv = await collectCsv(
      await exportService.exportInventoryMovementsCsv({}, 1),
    );
    expect(movementsCsv.chunkList.length).toBeGreaterThanOrEqual(3);
    expect(movementsCsv.text.startsWith(UTF8_BOM)).toBe(true);
    expect(movementsCsv.text).toContain(
      'id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data',
    );
    expect(movementsCsv.text).toContain("'=SUM(A1:A5)");
    expect(movementsCsv.text).toContain(
      `"'=HYPERLINK(""http://evil.example"",""click"")"`,
    );
    expect(movementsCsv.text).toContain(',terjual,-2.50,-5,');
    expect(movementsCsv.text).toContain(tx.transaksi.id_transaksi);
    expect(movementsCsv.text).toContain(harvest.panen.id_panen);
  });
});
