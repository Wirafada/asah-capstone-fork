import 'dotenv/config';
import Joi from 'joi';
import { databaseUrlSchema, readConfig } from '../config/auth-env.js';
import { createPool } from '../db/pool.js';
import { migrate } from '../db/migrate.js';

try {
  const direction = process.argv[2];
  if (direction !== 'up' && direction !== 'down')
    throw new Error('Gunakan perintah migrasi up atau down.');
  const config = readConfig(
    Joi.object<{ DATABASE_URL: string }>({ DATABASE_URL: databaseUrlSchema }),
    process.env,
  );
  const pool = createPool(config.DATABASE_URL);
  try {
    const migrations = await migrate(pool, direction);
    console.info(`Migrasi ${direction} selesai: ${migrations.length}.`);
  } finally {
    await pool.end();
  }
} catch {
  console.error(
    'Migrasi gagal. Periksa DATABASE_URL, izin database, dan berkas migrasi. Nilai koneksi tidak ditampilkan.',
  );
  process.exitCode = 1;
}
