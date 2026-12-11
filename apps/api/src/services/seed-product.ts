import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { parseCsvRecords } from './csv.js';

export interface ProductSeedRecord {
  slug: string;
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: string;
  minimal_pemesanan_kg: string;
  batas_stok_menipis_kg: string;
  saldo_kg: string;
  saldo_ekor: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
  tanggal_update: string;
  sumber_data: 'sintetis' | 'asli' | 'sistem';
  ref_sumber: string;
}

function resolveDefaultProductCsvPath(): string {
  return fileURLToPath(
    new URL('../../../../data/sintetis/produk_toko.csv', import.meta.url),
  );
}

function parseRequiredText(raw: string | undefined, field: string): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) {
    throw new Error(`Kolom wajib CSV "${field}" kosong atau tidak ditemukan.`);
  }
  return trimmed;
}

function parseRequiredInt(raw: string | undefined, field: string): number {
  const trimmed = parseRequiredText(raw, field);
  if (!/^[0-9]+$/.test(trimmed)) {
    throw new Error(`Nilai integer CSV tidak valid (${field}): "${raw}"`);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Nilai integer CSV harus positif (${field}): "${raw}"`);
  }
  return parsed;
}

function parseRequiredDecimal(
  raw: string | undefined,
  decimals: number,
  field: string,
  options: { allowZero?: boolean } = {},
): string {
  const trimmed = parseRequiredText(raw, field);
  if (!/^[0-9]+(?:\.[0-9]+)?$/.test(trimmed)) {
    throw new Error(`Nilai desimal CSV tidak valid (${field}): "${raw}"`);
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Nilai desimal CSV tidak valid (${field}): "${raw}"`);
  }
  if (options.allowZero ? parsed < 0 : parsed <= 0) {
    throw new Error(
      `Nilai desimal CSV harus ${options.allowZero ? 'tidak negatif' : 'positif'} (${field}): "${raw}"`,
    );
  }
  return parsed.toFixed(decimals);
}

function parseRequiredWhatsapp(raw: string | undefined, field: string): string {
  const trimmed = parseRequiredText(raw, field);
  if (!/^62[0-9]{7,13}$/.test(trimmed)) {
    throw new Error(
      `Nomor WhatsApp CSV tidak valid (${field}, wajib awalan 62): "${raw}"`,
    );
  }
  return trimmed;
}

function parseSumberData(
  raw: string | undefined,
  field: string,
): 'sintetis' | 'asli' | 'sistem' {
  const trimmed = raw?.trim() || 'sintetis';
  if (trimmed !== 'sintetis' && trimmed !== 'asli' && trimmed !== 'sistem') {
    throw new Error(`Nilai sumber_data CSV tidak valid (${field}): "${raw}"`);
  }
  return trimmed;
}

function parseRequiredDate(raw: string | undefined, field: string): string {
  const trimmed = parseRequiredText(raw, field);
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(trimmed)) {
    throw new Error(`Nilai tanggal CSV tidak valid (${field}): "${raw}"`);
  }
  return trimmed;
}

export async function loadProductSeedFromCsv(
  csvPath: string = resolveDefaultProductCsvPath(),
): Promise<ProductSeedRecord> {
  const csvContent = await readFile(csvPath, 'utf8');
  const rows = parseCsvRecords(csvContent);
  if (rows.length !== 1) {
    throw new Error(
      `File produk_toko.csv harus berisi tepat 1 baris (ditemukan ${rows.length}).`,
    );
  }
  const row = rows[0]!;
  return {
    slug: 'gurame-segar',
    nama_produk: parseRequiredText(row.nama_produk, 'nama_produk'),
    deskripsi: row.deskripsi?.trim() ?? '',
    harga_per_kg_rp: parseRequiredInt(row.harga_per_kg_rp, 'harga_per_kg_rp'),
    rata_ikan_per_kg: parseRequiredDecimal(
      row.rata_ikan_per_kg,
      2,
      'rata_ikan_per_kg',
    ),
    minimal_pemesanan_kg: parseRequiredDecimal(
      row.minimal_pemesanan_kg,
      2,
      'minimal_pemesanan_kg',
    ),
    batas_stok_menipis_kg: parseRequiredDecimal(
      row.batas_stok_menipis_kg,
      2,
      'batas_stok_menipis_kg',
      { allowZero: true },
    ),
    saldo_kg: '0.00',
    saldo_ekor: 0,
    url_foto: null,
    nomor_whatsapp: parseRequiredWhatsapp(row.nomor_whatsapp, 'nomor_whatsapp'),
    alamat: row.alamat?.trim() ?? '',
    jam_operasional: row.jam_operasional?.trim() ?? '',
    tanggal_update: parseRequiredDate(row.tanggal_update, 'tanggal_update'),
    sumber_data: parseSumberData(row.sumber_data, 'sumber_data'),
    ref_sumber: row.ref_sumber?.trim() ?? '',
  };
}

export async function seedProduct(
  pool: Pool,
  options: { csvPath?: string } = {},
): Promise<boolean> {
  const existing = await pool.query('SELECT 1 FROM products LIMIT 1');
  if (existing.rows.length > 0) return false;

  const seed = await loadProductSeedFromCsv(options.csvPath);
  const inserted = await pool.query(
    `INSERT INTO products (
      id,
      slug,
      nama_produk,
      deskripsi,
      harga_per_kg_rp,
      rata_ikan_per_kg,
      minimal_pemesanan_kg,
      batas_stok_menipis_kg,
      saldo_kg,
      saldo_ekor,
      url_foto,
      nomor_whatsapp,
      alamat,
      jam_operasional,
      tanggal_update,
      sumber_data,
      ref_sumber
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::date, $16, $17
    ) ON CONFLICT (slug) DO NOTHING RETURNING id`,
    [
      randomUUID(),
      seed.slug,
      seed.nama_produk,
      seed.deskripsi,
      seed.harga_per_kg_rp,
      seed.rata_ikan_per_kg,
      seed.minimal_pemesanan_kg,
      seed.batas_stok_menipis_kg,
      seed.saldo_kg,
      seed.saldo_ekor,
      seed.url_foto,
      seed.nomor_whatsapp,
      seed.alamat,
      seed.jam_operasional,
      seed.tanggal_update,
      seed.sumber_data,
      seed.ref_sumber,
    ],
  );
  return inserted.rowCount === 1;
}
