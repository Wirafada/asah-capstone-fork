import type { Pool, PoolClient } from 'pg';
import type { UpdateProductInput } from '../validation/product.js';

export interface PublicProduct {
  name: string;
  description: string;
  pricePerKgIdr: number;
  avgFishPerKg: number;
  minOrderKg: number;
  availableWeightKg: number;
  imageUrl: string | null;
  whatsappNumber: string;
  storeAddress: string;
  operatingHours: string;
}

export interface AdminProduct extends PublicProduct {
  id: string;
  slug: string;
  availableFishCount: number;
  lowStockThresholdKg: number;
  isActive: boolean;
  updatedAt: string;
}

export interface DbProductRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_per_kg_idr: string | number;
  avg_fish_per_kg: string | number;
  min_order_kg: string | number;
  low_stock_threshold_kg: string | number;
  available_weight_kg: string | number;
  available_fish_count: number;
  image_url: string | null;
  whatsapp_number: string;
  store_address: string;
  operating_hours: string;
  is_active: boolean;
  updated_at: Date;
}

export const PRODUCT_ADMIN_COLUMNS = `id, slug, name, description, price_per_kg_idr, avg_fish_per_kg,
              min_order_kg, low_stock_threshold_kg, available_weight_kg,
              available_fish_count, image_url, whatsapp_number, store_address,
              operating_hours, is_active, updated_at`;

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
    name: row.name,
    description: row.description,
    pricePerKgIdr: parseSafeRupiah(row.price_per_kg_idr),
    avgFishPerKg: parseNumericKg(row.avg_fish_per_kg),
    minOrderKg: parseNumericKg(row.min_order_kg),
    lowStockThresholdKg: parseNumericKg(row.low_stock_threshold_kg),
    availableWeightKg: parseNumericKg(row.available_weight_kg),
    availableFishCount: row.available_fish_count,
    imageUrl: row.image_url,
    whatsappNumber: row.whatsapp_number,
    storeAddress: row.store_address,
    operatingHours: row.operating_hours,
    isActive: row.is_active,
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapPublicProduct(row: DbProductRow): PublicProduct {
  return {
    name: row.name,
    description: row.description,
    pricePerKgIdr: parseSafeRupiah(row.price_per_kg_idr),
    avgFishPerKg: parseNumericKg(row.avg_fish_per_kg),
    minOrderKg: parseNumericKg(row.min_order_kg),
    availableWeightKg: parseNumericKg(row.available_weight_kg),
    imageUrl: row.image_url,
    whatsappNumber: row.whatsapp_number,
    storeAddress: row.store_address,
    operatingHours: row.operating_hours,
  };
}

export class ProductRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async findActivePublic(): Promise<PublicProduct | undefined> {
    const result = await this.db.query<DbProductRow>(
      `SELECT name, description, price_per_kg_idr, avg_fish_per_kg, min_order_kg,
              available_weight_kg, image_url, whatsapp_number, store_address, operating_hours
       FROM products
       WHERE is_active = true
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
       SET name = $1,
           description = $2,
           price_per_kg_idr = $3,
           avg_fish_per_kg = $4,
           min_order_kg = $5,
           low_stock_threshold_kg = $6,
           image_url = $7,
           whatsapp_number = $8,
           store_address = $9,
           operating_hours = $10,
           updated_at = now()
       WHERE id = (
         SELECT id
         FROM products
         ORDER BY (slug = 'gurame-segar') DESC, created_at ASC, id ASC
         LIMIT 1
       )
       RETURNING id, slug, name, description, price_per_kg_idr, avg_fish_per_kg,
                 min_order_kg, low_stock_threshold_kg, available_weight_kg,
                 available_fish_count, image_url, whatsapp_number, store_address,
                 operating_hours, is_active, updated_at`,
      [
        input.name,
        input.description,
        input.pricePerKgIdr,
        input.avgFishPerKg.toFixed(2),
        input.minOrderKg.toFixed(2),
        input.lowStockThresholdKg.toFixed(2),
        input.imageUrl,
        input.whatsappNumber,
        input.storeAddress,
        input.operatingHours,
      ],
    );
    const row = result.rows[0];
    return row ? mapAdminProduct(row) : undefined;
  }
}
