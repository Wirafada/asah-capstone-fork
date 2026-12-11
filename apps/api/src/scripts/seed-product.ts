import 'dotenv/config';
import Joi from 'joi';
import { databaseUrlSchema, readConfig } from '../config/auth-env.js';
import { createPool } from '../db/pool.js';
import { seedProduct } from '../services/seed-product.js';

try {
  const config = readConfig(
    Joi.object<{ DATABASE_URL: string }>({ DATABASE_URL: databaseUrlSchema }),
    process.env,
  );
  const pool = createPool(config.DATABASE_URL);
  try {
    const created = await seedProduct(pool);
    console.info(
      created
        ? 'Produk default berhasil dibuat.'
        : 'Produk sudah tersedia. Data tidak diubah.',
    );
  } finally {
    await pool.end();
  }
} catch (error) {
  const detail =
    error instanceof Error ? error.message : 'Kesalahan tidak diketahui.';
  console.error(
    `Seeder produk gagal (${detail}). Periksa DATABASE_URL, file data/sintetis/produk_toko.csv, dan pastikan migrasi sudah dijalankan.`,
  );
  process.exitCode = 1;
}
