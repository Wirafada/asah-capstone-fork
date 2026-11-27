import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  PickupMethod,
  TransactionStatus,
} from '../validation/transaction.js';
import { parseNumericKg, parseSafeRupiah } from './product.repository.js';

export interface TransactionRecord {
  id: string;
  productId: string;
  transactionDate: string;
  fishCount: number;
  weightKg: number;
  pricePerKgIdr: number;
  cashInflowIdr: number;
  pickupMethod: PickupMethod;
  buyerName: string;
  notes: string;
  status: TransactionStatus;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidedByName: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface TransactionSummary {
  completedCount: number;
  totalCashInflowIdr: number;
  totalSoldWeightKg: number;
  totalSoldFishCount: number;
}

export interface TransactionPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface DbTransactionRow {
  id: string;
  product_id: string;
  transaction_date: string;
  fish_count: number;
  weight_kg: string | number;
  price_per_kg_idr: string | number;
  cash_inflow_idr: string | number;
  pickup_method: PickupMethod;
  buyer_name: string;
  notes: string;
  status: TransactionStatus;
  void_reason: string | null;
  voided_at: Date | string | null;
  voided_by: string | null;
  voided_by_name: string | null;
  created_by: string;
  created_by_name: string;
  created_at: Date | string;
}

interface DbLockedTransactionRow {
  id: string;
  product_id: string;
  fish_count: number;
  weight_kg: string | number;
  status: TransactionStatus;
}

interface DbTransactionListAggregateRow {
  total: number;
  total_pages: number;
  effective_page: number;
  completed_count: number;
  total_cash_inflow_idr: string;
  total_weight_hundredths: string;
  total_fish_count: string;
  rows: DbTransactionRow[];
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function toNullableIsoString(value: Date | string | null): string | null {
  if (value === null) return null;
  return toIsoString(value);
}

function parseSafeWhole(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

function mapTransaction(row: DbTransactionRow): TransactionRecord {
  return {
    id: row.id,
    productId: row.product_id,
    transactionDate: row.transaction_date,
    fishCount: row.fish_count,
    weightKg: parseNumericKg(row.weight_kg),
    pricePerKgIdr: parseSafeRupiah(row.price_per_kg_idr),
    cashInflowIdr: parseSafeRupiah(row.cash_inflow_idr),
    pickupMethod: row.pickup_method,
    buyerName: row.buyer_name,
    notes: row.notes,
    status: row.status,
    voidReason: row.void_reason,
    voidedAt: toNullableIsoString(row.voided_at),
    voidedBy: row.voided_by,
    voidedByName: row.voided_by_name,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: toIsoString(row.created_at),
  };
}

const TRANSACTION_SELECT_COLUMNS = `
  t.id,
  t.product_id,
  to_char(t.transaction_date, 'YYYY-MM-DD') AS transaction_date,
  t.fish_count,
  t.weight_kg,
  t.price_per_kg_idr,
  t.cash_inflow_idr,
  t.pickup_method,
  t.buyer_name,
  t.notes,
  t.status,
  t.void_reason,
  t.voided_at,
  t.voided_by,
  vu.name AS voided_by_name,
  t.created_by,
  cu.name AS created_by_name,
  t.created_at
`;

function buildTransactionWhereClause(query: {
  dateFrom?: string;
  dateTo?: string;
  pickupMethod?: PickupMethod;
  status?: TransactionStatus;
}): { whereClause: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.dateFrom) {
    values.push(query.dateFrom);
    conditions.push(`t.transaction_date >= $${values.length}::date`);
  }

  if (query.dateTo) {
    values.push(query.dateTo);
    conditions.push(`t.transaction_date <= $${values.length}::date`);
  }

  if (query.pickupMethod) {
    values.push(query.pickupMethod);
    conditions.push(`t.pickup_method = $${values.length}`);
  }

  if (query.status) {
    values.push(query.status);
    conditions.push(`t.status = $${values.length}`);
  }

  return {
    whereClause:
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

export class TransactionRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async create(params: {
    productId: string;
    adminUserId: string;
    cashInflowIdr: number;
    input: CreateTransactionInput;
  }): Promise<TransactionRecord> {
    const id = randomUUID();
    const { input } = params;
    const result = await this.db.query<DbTransactionRow>(
      `WITH inserted AS (
         INSERT INTO transactions (
           id,
           product_id,
           transaction_date,
           fish_count,
           weight_kg,
           price_per_kg_idr,
           cash_inflow_idr,
           pickup_method,
           buyer_name,
           notes,
           status,
           created_by
         )
         VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, 'completed', $11)
         RETURNING id, product_id, transaction_date, fish_count, weight_kg,
                   price_per_kg_idr, cash_inflow_idr, pickup_method, buyer_name,
                   notes, status, void_reason, voided_at, voided_by,
                   created_by, created_at
       )
       SELECT ${TRANSACTION_SELECT_COLUMNS}
       FROM inserted t
       JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users vu ON vu.id = t.voided_by`,
      [
        id,
        params.productId,
        input.transactionDate,
        input.fishCount,
        input.weightKg.toFixed(2),
        input.pricePerKgIdr,
        params.cashInflowIdr,
        input.pickupMethod,
        input.buyerName,
        input.notes,
        params.adminUserId,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan transaksi penjualan.');
    }
    return mapTransaction(row);
  }

  async findByIdForUpdate(id: string): Promise<{
    id: string;
    productId: string;
    fishCount: number;
    weightKg: number;
    status: TransactionStatus;
  } | null> {
    const result = await this.db.query<DbLockedTransactionRow>(
      `SELECT id, product_id, fish_count, weight_kg, status
       FROM transactions
       WHERE id = $1
       FOR UPDATE`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      productId: row.product_id,
      fishCount: row.fish_count,
      weightKg: parseNumericKg(row.weight_kg),
      status: row.status,
    };
  }

  async markVoided(params: {
    id: string;
    voidReason: string;
    voidedBy: string;
  }): Promise<TransactionRecord | null> {
    const result = await this.db.query<DbTransactionRow>(
      `WITH updated AS (
         UPDATE transactions
         SET status = 'voided',
             void_reason = $2,
             voided_at = now(),
             voided_by = $3
         WHERE id = $1 AND status = 'completed'
         RETURNING id, product_id, transaction_date, fish_count, weight_kg,
                   price_per_kg_idr, cash_inflow_idr, pickup_method, buyer_name,
                   notes, status, void_reason, voided_at, voided_by,
                   created_by, created_at
       )
       SELECT ${TRANSACTION_SELECT_COLUMNS}
       FROM updated t
       JOIN users cu ON cu.id = t.created_by
       LEFT JOIN users vu ON vu.id = t.voided_by`,
      [params.id, params.voidReason, params.voidedBy],
    );
    const row = result.rows[0];
    return row ? mapTransaction(row) : null;
  }

  async *streamForExport(
    query: {
      dateFrom?: string;
      dateTo?: string;
      pickupMethod?: PickupMethod;
      status?: TransactionStatus;
    },
    batchSize = 500,
  ): AsyncGenerator<TransactionRecord[], void, void> {
    const { whereClause, values } = buildTransactionWhereClause(query);
    const sql = `SELECT ${TRANSACTION_SELECT_COLUMNS}
                 FROM transactions t
                 JOIN users cu ON cu.id = t.created_by
                 LEFT JOIN users vu ON vu.id = t.voided_by
                 ${whereClause}
                 ORDER BY t.transaction_date DESC, t.created_at DESC, t.id DESC`;
    for await (const batch of streamPgCursor<DbTransactionRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapTransaction);
    }
  }

  async list(query: ListTransactionsQuery): Promise<{
    transactions: TransactionRecord[];
    summary: TransactionSummary;
    pagination: TransactionPagination;
  }> {
    const { whereClause, values } = buildTransactionWhereClause(query);
    const limitParam = values.length + 1;
    const pageParam = values.length + 2;

    const result = await this.db.query<DbTransactionListAggregateRow>(
      `WITH filtered AS (
         SELECT t.id, t.product_id, t.transaction_date, t.fish_count, t.weight_kg,
                t.price_per_kg_idr, t.cash_inflow_idr, t.pickup_method,
                t.buyer_name, t.notes, t.status, t.void_reason, t.voided_at,
                t.voided_by, t.created_by, t.created_at
         FROM transactions t
         ${whereClause}
       ),
       agg AS (
         SELECT COUNT(*)::integer AS total,
                GREATEST(1, CEIL(COUNT(*)::numeric / $${limitParam}))::integer AS total_pages,
                COUNT(*) FILTER (WHERE status = 'completed')::integer AS completed_count,
                COALESCE(SUM(cash_inflow_idr) FILTER (WHERE status = 'completed'), 0)::text AS total_cash_inflow_idr,
                COALESCE(ROUND(SUM(weight_kg) FILTER (WHERE status = 'completed') * 100), 0)::text AS total_weight_hundredths,
                COALESCE(SUM(fish_count) FILTER (WHERE status = 'completed'), 0)::text AS total_fish_count
         FROM filtered
       ),
       ranked AS (
         SELECT f.id,
                ROW_NUMBER() OVER (ORDER BY f.transaction_date DESC, f.created_at DESC, f.id DESC) AS rn
         FROM filtered f
       ),
       paged AS (
         SELECT f.id,
                f.product_id,
                to_char(f.transaction_date, 'YYYY-MM-DD') AS transaction_date,
                f.fish_count,
                f.weight_kg,
                f.price_per_kg_idr,
                f.cash_inflow_idr,
                f.pickup_method,
                f.buyer_name,
                f.notes,
                f.status,
                f.void_reason,
                CASE
                  WHEN f.voided_at IS NULL THEN NULL
                  ELSE to_char(f.voided_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
                END AS voided_at,
                f.voided_by,
                vu.name AS voided_by_name,
                f.created_by,
                cu.name AS created_by_name,
                to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
                r.rn
         FROM ranked r
         CROSS JOIN agg a
         JOIN filtered f ON f.id = r.id
         JOIN users cu ON cu.id = f.created_by
         LEFT JOIN users vu ON vu.id = f.voided_by
         WHERE r.rn > (LEAST($${pageParam}::integer, a.total_pages) - 1) * $${limitParam}
           AND r.rn <= LEAST($${pageParam}::integer, a.total_pages) * $${limitParam}
       )
       SELECT a.total,
              a.total_pages,
              LEAST($${pageParam}::integer, a.total_pages) AS effective_page,
              a.completed_count,
              a.total_cash_inflow_idr,
              a.total_weight_hundredths,
              a.total_fish_count,
              COALESCE(
                (SELECT json_agg(to_jsonb(p) - 'rn' ORDER BY p.rn ASC) FROM paged p),
                '[]'::json
              ) AS rows
       FROM agg a`,
      [...values, query.limit, query.page],
    );

    const row = result.rows[0];
    const totalCashInflowIdr = parseSafeWhole(
      row?.total_cash_inflow_idr ?? '0',
    );
    const totalWeightHundredths = parseSafeWhole(
      row?.total_weight_hundredths ?? '0',
    );
    const totalSoldFishCount = parseSafeWhole(row?.total_fish_count ?? '0');

    return {
      transactions: (row?.rows ?? []).map(mapTransaction),
      summary: {
        completedCount: row?.completed_count ?? 0,
        totalCashInflowIdr,
        totalSoldWeightKg: totalWeightHundredths / 100,
        totalSoldFishCount,
      },
      pagination: {
        page: row?.effective_page ?? 1,
        limit: query.limit,
        total: row?.total ?? 0,
        totalPages: row?.total_pages ?? 1,
      },
    };
  }
}
