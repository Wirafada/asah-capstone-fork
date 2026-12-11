import { Pool, type PoolClient, type QueryResultRow } from 'pg';

export function createPool(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 10,
    // Allow Neon serverless compute wake-up and TLS handshake.
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  });
  pool.on('error', () => console.error('Koneksi PostgreSQL terputus.'));
  return pool;
}

export async function transaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

function isPool(db: Pool | PoolClient): db is Pool {
  return 'connect' in db && typeof db.connect === 'function';
}

/**
 * Stream PostgreSQL query results in bounded batches via a read-only server cursor.
 */
export async function* streamPgCursor<Row extends QueryResultRow>(
  db: Pool | PoolClient,
  sql: string,
  values: unknown[],
  batchSize = 500,
  statementTimeoutMs = 30_000,
): AsyncGenerator<Row[], void, void> {
  const safeBatchSize = Math.max(1, Math.trunc(batchSize));
  const safeTimeoutMs = Math.max(
    1_000,
    Math.min(300_000, Math.trunc(statementTimeoutMs)),
  );
  const ownClient = isPool(db);
  const client = ownClient ? await db.connect() : db;
  let inTx = false;
  let cursorOpened = false;

  try {
    if (ownClient) {
      await client.query('BEGIN READ ONLY');
      inTx = true;
      await client.query(`SET LOCAL statement_timeout = ${safeTimeoutMs}`);
    }
    await client.query(
      `DECLARE csv_export_cursor NO SCROLL CURSOR FOR ${sql}`,
      values,
    );
    cursorOpened = true;

    while (true) {
      const batch = await client.query<Row>(
        `FETCH ${safeBatchSize} FROM csv_export_cursor`,
      );
      if (batch.rows.length === 0) break;
      yield batch.rows;
    }

    await client.query('CLOSE csv_export_cursor');
    cursorOpened = false;
    if (ownClient) {
      await client.query('COMMIT');
      inTx = false;
    }
  } finally {
    try {
      if (cursorOpened) {
        await client.query('CLOSE csv_export_cursor');
      }
      if (ownClient && inTx) {
        await client.query('ROLLBACK');
      }
    } catch {
      // Connection cleanup error will be handled when releasing the client.
    }
    if (ownClient) {
      client.release();
    }
  }
}
