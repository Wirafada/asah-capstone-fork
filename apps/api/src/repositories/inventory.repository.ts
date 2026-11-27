import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type {
  InventoryReason,
  ListMovementsQuery,
} from '../validation/inventory.js';
import {
  mapAdminProduct,
  parseNumericKg,
  PRODUCT_ADMIN_COLUMNS,
  type AdminProduct,
  type DbProductRow,
} from './product.repository.js';

export interface InventoryMovement {
  id: string;
  productId: string;
  transactionId: string | null;
  reason: InventoryReason;
  deltaWeightKg: number;
  deltaFishCount: number;
  balanceWeightKg: number;
  balanceFishCount: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface MovementPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface DbMovementRow {
  id: string;
  product_id: string;
  transaction_id: string | null;
  reason: InventoryReason;
  delta_weight_kg: string | number;
  delta_fish_count: number;
  balance_weight_kg: string | number;
  balance_fish_count: number;
  notes: string;
  created_by: string;
  created_by_name: string;
  created_at: Date;
}

function mapMovement(row: DbMovementRow): InventoryMovement {
  return {
    id: row.id,
    productId: row.product_id,
    transactionId: row.transaction_id,
    reason: row.reason,
    deltaWeightKg: parseNumericKg(row.delta_weight_kg),
    deltaFishCount: row.delta_fish_count,
    balanceWeightKg: parseNumericKg(row.balance_weight_kg),
    balanceFishCount: row.balance_fish_count,
    notes: row.notes,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at.toISOString(),
  };
}

function buildMovementWhereClause(
  productId: string,
  query: {
    reason?: InventoryReason;
    dateFrom?: string;
    dateTo?: string;
  },
): { whereClause: string; values: unknown[] } {
  const conditions: string[] = ['m.product_id = $1'];
  const values: unknown[] = [productId];

  if (query.reason) {
    values.push(query.reason);
    conditions.push(`m.reason = $${values.length}`);
  }

  if (query.dateFrom) {
    values.push(query.dateFrom);
    conditions.push(
      `m.created_at >= ($${values.length}::date AT TIME ZONE 'Asia/Jakarta')`,
    );
  }

  if (query.dateTo) {
    values.push(query.dateTo);
    conditions.push(
      `m.created_at < (($${values.length}::date + 1) AT TIME ZONE 'Asia/Jakarta')`,
    );
  }

  return {
    whereClause: conditions.join(' AND '),
    values,
  };
}

export class InventoryRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async insertMovementAndUpdateStock(params: {
    productId: string;
    reason: InventoryReason;
    deltaWeightKg: number;
    deltaFishCount: number;
    balanceWeightKg: number;
    balanceFishCount: number;
    notes: string;
    createdBy: string;
    transactionId?: string | null;
  }): Promise<{ product: AdminProduct; movement: InventoryMovement }> {
    const productResult = await this.db.query<DbProductRow>(
      `UPDATE products
       SET available_weight_kg = $2,
           available_fish_count = $3,
           updated_at = now()
       WHERE id = $1
       RETURNING ${PRODUCT_ADMIN_COLUMNS}`,
      [
        params.productId,
        params.balanceWeightKg.toFixed(2),
        params.balanceFishCount,
      ],
    );
    const productRow = productResult.rows[0];
    if (!productRow) {
      throw new Error('Produk tidak ditemukan saat memperbarui stok.');
    }

    const movementId = randomUUID();
    const movementResult = await this.db.query<DbMovementRow>(
      `WITH inserted AS (
         INSERT INTO inventory_movements (
           id,
           product_id,
           transaction_id,
           reason,
           delta_weight_kg,
           delta_fish_count,
           balance_weight_kg,
           balance_fish_count,
           notes,
           created_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, product_id, transaction_id, reason, delta_weight_kg,
                   delta_fish_count, balance_weight_kg, balance_fish_count,
                   notes, created_by, created_at
       )
       SELECT i.id, i.product_id, i.transaction_id, i.reason, i.delta_weight_kg,
              i.delta_fish_count, i.balance_weight_kg, i.balance_fish_count,
              i.notes, i.created_by, u.name AS created_by_name, i.created_at
       FROM inserted i
       JOIN users u ON u.id = i.created_by`,
      [
        movementId,
        params.productId,
        params.transactionId ?? null,
        params.reason,
        params.deltaWeightKg.toFixed(2),
        params.deltaFishCount,
        params.balanceWeightKg.toFixed(2),
        params.balanceFishCount,
        params.notes,
        params.createdBy,
      ],
    );

    const movementRow = movementResult.rows[0];
    if (!movementRow) {
      throw new Error('Gagal mencatat riwayat mutasi stok.');
    }

    return {
      product: mapAdminProduct(productRow),
      movement: mapMovement(movementRow),
    };
  }

  async *streamForExport(
    productId: string,
    query: {
      reason?: InventoryReason;
      dateFrom?: string;
      dateTo?: string;
    },
    batchSize = 500,
  ): AsyncGenerator<InventoryMovement[], void, void> {
    const { whereClause, values } = buildMovementWhereClause(productId, query);
    const sql = `SELECT m.id, m.product_id, m.transaction_id, m.reason, m.delta_weight_kg,
                        m.delta_fish_count, m.balance_weight_kg, m.balance_fish_count,
                        m.notes, m.created_by, u.name AS created_by_name, m.created_at
                 FROM inventory_movements m
                 JOIN users u ON u.id = m.created_by
                 WHERE ${whereClause}
                 ORDER BY m.created_at DESC, m.id DESC`;
    for await (const batch of streamPgCursor<DbMovementRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapMovement);
    }
  }

  async listByProduct(
    productId: string,
    query: ListMovementsQuery,
  ): Promise<{
    movements: InventoryMovement[];
    pagination: MovementPagination;
  }> {
    const { whereClause, values } = buildMovementWhereClause(productId, query);
    const countResult = await this.db.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM inventory_movements m
       WHERE ${whereClause}`,
      values,
    );
    const total = Number.parseInt(countResult.rows[0]?.total ?? '0', 10);
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const offset = (query.page - 1) * query.limit;

    const listValues = [...values, query.limit, offset];
    const rowsResult = await this.db.query<DbMovementRow>(
      `SELECT m.id, m.product_id, m.transaction_id, m.reason, m.delta_weight_kg,
              m.delta_fish_count, m.balance_weight_kg, m.balance_fish_count,
              m.notes, m.created_by, u.name AS created_by_name, m.created_at
       FROM inventory_movements m
       JOIN users u ON u.id = m.created_by
       WHERE ${whereClause}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      listValues,
    );

    return {
      movements: rowsResult.rows.map(mapMovement),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
    };
  }
}
