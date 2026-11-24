import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export const DEFAULT_PRODUCT_SEED = {
  slug: 'gurame-segar',
  name: 'Ikan Gurame Segar',
  description:
    'Gurame sehat dari kolam sendiri. Tersedia hidup atau dibersihkan sesuai permintaan.',
  pricePerKgIdr: 45000,
  avgFishPerKg: '2.50',
  minOrderKg: '1.00',
  lowStockThresholdKg: '10.00',
  availableWeightKg: '0.00',
  availableFishCount: 0,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
} as const;

export async function seedProduct(pool: Pool): Promise<boolean> {
  const existing = await pool.query('SELECT 1 FROM products LIMIT 1');
  if (existing.rows.length > 0) return false;

  const inserted = await pool.query(
    `INSERT INTO products (
      id,
      slug,
      name,
      description,
      price_per_kg_idr,
      avg_fish_per_kg,
      min_order_kg,
      low_stock_threshold_kg,
      available_weight_kg,
      available_fish_count,
      image_url,
      whatsapp_number,
      store_address,
      operating_hours
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
    ) ON CONFLICT (slug) DO NOTHING RETURNING id`,
    [
      randomUUID(),
      DEFAULT_PRODUCT_SEED.slug,
      DEFAULT_PRODUCT_SEED.name,
      DEFAULT_PRODUCT_SEED.description,
      DEFAULT_PRODUCT_SEED.pricePerKgIdr,
      DEFAULT_PRODUCT_SEED.avgFishPerKg,
      DEFAULT_PRODUCT_SEED.minOrderKg,
      DEFAULT_PRODUCT_SEED.lowStockThresholdKg,
      DEFAULT_PRODUCT_SEED.availableWeightKg,
      DEFAULT_PRODUCT_SEED.availableFishCount,
      DEFAULT_PRODUCT_SEED.imageUrl,
      DEFAULT_PRODUCT_SEED.whatsappNumber,
      DEFAULT_PRODUCT_SEED.storeAddress,
      DEFAULT_PRODUCT_SEED.operatingHours,
    ],
  );
  return inserted.rowCount === 1;
}
