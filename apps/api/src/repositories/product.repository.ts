import type { Pool, PoolClient } from 'pg';
import {
  formatJakartaIsoTimestamp,
  type SumberData,
} from '../validation/common.js';
import type { UpdateProductInput } from '../validation/product.js';

export interface PublicProduct {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: number;
  minimal_pemesanan_kg: number;
  saldo_kg: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
  tanggal_update: string;
  sumber_data: SumberData;
  ref_sumber: string;
}

export interface AdminProduct extends PublicProduct {
  id: string;
  slug: string;
  saldo_ekor: number;
  batas_stok_menipis_kg: number;
  aktif: boolean;
  diperbarui_pada: string;
}

export interface DbProductRow {
  id: string;
  slug: string;
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: string | number;
  rata_ikan_per_kg: string | number;
  minimal_pemesanan_kg: string | number;
  batas_stok_menipis_kg: string | number;
  saldo_kg: string | number;
  saldo_ekor: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
  aktif: boolean;
  tanggal_update: string;
  sumber_data: SumberData;
  ref_sumber: string;
  updated_at: Date;
}

export const PRODUCT_ADMIN_COLUMNS = `id, slug, nama_produk, deskripsi, harga_per_kg_rp, rata_ikan_per_kg,
              minimal_pemesanan_kg, batas_stok_menipis_kg, saldo_kg,
              saldo_ekor, url_foto, nomor_whatsapp, alamat,
              jam_operasional, aktif, to_char(tanggal_update, 'YYYY-MM-DD') AS tanggal_update,
              sumber_data, ref_sumber, updated_at`;

export function parseNumericKg(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Math.round(parsed * 100) / 100;
}

export function parseSafeRupiah(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai Rupiah melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

export function mapAdminProduct(row: DbProductRow): AdminProduct {
  return {
    id: row.id,
    slug: row.slug,
    nama_produk: row.nama_produk,
    deskripsi: row.deskripsi,
    harga_per_kg_rp: parseSafeRupiah(row.harga_per_kg_rp),
    rata_ikan_per_kg: parseNumericKg(row.rata_ikan_per_kg),
    minimal_pemesanan_kg: parseNumericKg(row.minimal_pemesanan_kg),
    batas_stok_menipis_kg: parseNumericKg(row.batas_stok_menipis_kg),
    saldo_kg: parseNumericKg(row.saldo_kg),
    saldo_ekor: row.saldo_ekor,
    url_foto: row.url_foto,
    nomor_whatsapp: row.nomor_whatsapp,
    alamat: row.alamat,
    jam_operasional: row.jam_operasional,
    aktif: row.aktif,
    tanggal_update: row.tanggal_update,
    sumber_data: row.sumber_data,
    ref_sumber: row.ref_sumber,
    diperbarui_pada:
      formatJakartaIsoTimestamp(row.updated_at) ?? row.updated_at.toISOString(),
  };
}

function mapPublicProduct(row: DbProductRow): PublicProduct {
  return {
    nama_produk: row.nama_produk,
    deskripsi: row.deskripsi,
    harga_per_kg_rp: parseSafeRupiah(row.harga_per_kg_rp),
    rata_ikan_per_kg: parseNumericKg(row.rata_ikan_per_kg),
    minimal_pemesanan_kg: parseNumericKg(row.minimal_pemesanan_kg),
    saldo_kg: parseNumericKg(row.saldo_kg),
    url_foto: row.url_foto,
    nomor_whatsapp: row.nomor_whatsapp,
    alamat: row.alamat,
    jam_operasional: row.jam_operasional,
    tanggal_update: row.tanggal_update,
    sumber_data: row.sumber_data,
    ref_sumber: row.ref_sumber,
  };
}

export class ProductRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async findActivePublic(): Promise<PublicProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `SELECT nama_produk, deskripsi, harga_per_kg_rp, rata_ikan_per_kg, minimal_pemesanan_kg,
              saldo_kg, url_foto, nomor_whatsapp, alamat, jam_operasional,
              to_char(tanggal_update, 'YYYY-MM-DD') AS tanggal_update,
              sumber_data, ref_sumber, updated_at
       FROM products
       WHERE aktif = true
       ORDER BY (slug = 'gurame-segar') DESC, created_at ASC, id ASC
       LIMIT 1`,
    );
    const row = result.rows[0];
    return row ? mapPublicProduct(row) : undefined;
  }

  async findPrimaryAdmin(): Promise<AdminProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `SELECT ${PRODUCT_ADMIN_COLUMNS}
       FROM products
       ORDER BY (slug = 'gurame-segar') DESC, created_at ASC, id ASC
       LIMIT 1`,
    );
    const row = result.rows[0];
    return row ? mapAdminProduct(row) : undefined;
  }

  async findPrimaryAdminForUpdate(): Promise<AdminProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `SELECT ${PRODUCT_ADMIN_COLUMNS}
       FROM products
       ORDER BY (slug = 'gurame-segar') DESC, created_at ASC, id ASC
       LIMIT 1
       FOR UPDATE`,
    );
    const row = result.rows[0];
    return row ? mapAdminProduct(row) : undefined;
  }

  async findByIdForUpdate(id: string): Promise<AdminProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `SELECT ${PRODUCT_ADMIN_COLUMNS}
       FROM products
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    return row ? mapAdminProduct(row) : undefined;
  }

  async updatePrimary(
    input: UpdateProductInput,
  ): Promise<AdminProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `UPDATE products
       SET nama_produk = $1,
           deskripsi = $2,
           harga_per_kg_rp = $3,
           rata_ikan_per_kg = $4,
           minimal_pemesanan_kg = $5,
           batas_stok_menipis_kg = $6,
           url_foto = $7,
           nomor_whatsapp = $8,
           alamat = $9,
           jam_operasional = $10,
           tanggal_update = (now() AT TIME ZONE 'Asia/Jakarta')::date,
           sumber_data = 'sistem',
           ref_sumber = '',
           updated_at = now()
       WHERE id = (
         SELECT id
         FROM products
         ORDER BY (slug = 'gurame-segar') DESC, created_at ASC, id ASC
         LIMIT 1
       )
       RETURNING ${PRODUCT_ADMIN_COLUMNS}`,
      [
        input.nama_produk,
        input.deskripsi,
        input.harga_per_kg_rp,
        input.rata_ikan_per_kg.toFixed(2),
        input.minimal_pemesanan_kg.toFixed(2),
        input.batas_stok_menipis_kg.toFixed(2),
        input.url_foto,
        input.nomor_whatsapp,
        input.alamat,
        input.jam_operasional,
      ],
    );
    const row = result.rows[0];
    return row ? mapAdminProduct(row) : undefined;
  }
}
