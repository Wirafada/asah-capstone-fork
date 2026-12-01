import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import type { Pool } from 'pg';

export async function migrate(
  pool: Pool,
  direction: 'up' | 'down',
  schema = 'public',
) {
  const client = await pool.connect();
  try {
    return await runner({
      dbClient: client,
      direction,
      dir: fileURLToPath(new URL('./migrations/', import.meta.url)),
      ignorePattern: '.*\\.(?:map|d\\.ts)',
      migrationsTable: 'pgmigrations',
      migrationsSchema: schema,
      schema,
      singleTransaction: true,
      checkOrder: true,
      count: direction === 'down' ? 1 : Infinity,
      log: () => {},
    });
  } finally {
    client.release();
  }
}
