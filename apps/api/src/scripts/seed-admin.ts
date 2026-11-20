import 'dotenv/config';
import Joi from 'joi';
import { databaseUrlSchema, readConfig } from '../config/auth-env.js';
import { createPool } from '../db/pool.js';
import { seedAdmin } from '../services/seed-admin.js';

try {
  const config = readConfig(
    Joi.object<{ DATABASE_URL: string }>({ DATABASE_URL: databaseUrlSchema }),
    process.env,
  );
  const pool = createPool(config.DATABASE_URL);
  try {
    const created = await seedAdmin(pool, {
      ADMIN_NAME: process.env.ADMIN_NAME,
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
    });
    console.info(
      created
        ? 'Akun admin berhasil dibuat.'
        : 'Akun sudah tersedia. Kredensial tidak diubah.',
    );
  } finally {
    await pool.end();
  }
} catch {
  console.error(
    'Seeder gagal. Periksa DATABASE_URL, ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, dan pastikan migrasi sudah dijalankan.',
  );
  process.exitCode = 1;
}
