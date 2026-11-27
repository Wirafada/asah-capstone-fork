import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { streamPgCursor } from '../db/pool.js';
import type {
  ListHarvestsQuery,
  SaveHarvestInput,
} from '../validation/harvest.js';
import { parseNumericKg } from './product.repository.js';

export interface HarvestRecord {
  id: string;
  harvestDate: string;
  fishCount: number;
  weightKg: number;
  pondLocation: string;
  notes: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface HarvestSummary {
  totalHarvestedWeightKg: number;
  totalHarvestedFishCount: number;
}

export interface HarvestPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface DbHarvestRow {
  id: string;
  harvest_date: string;
  fish_count: number;
  weight_kg: string | number;
  pond_location: string;
  notes: string;
  created_by: string;
  created_by_name: string;
  updated_by: string;
  updated_by_name: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface DbHarvestListAggregateRow {
  total: number;
  total_pages: number;
  effective_page: number;
  total_weight_hundredths: string;
  total_fish_count: string;
  rows: DbHarvestRow[];
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function parseSafeWhole(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

function mapHarvest(row: DbHarvestRow): HarvestRecord {
  return {
    id: row.id,
    harvestDate: row.harvest_date,
    fishCount: row.fish_count,
    weightKg: parseNumericKg(row.weight_kg),
    pondLocation: row.pond_location,
    notes: row.notes,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

const HARVEST_SELECT_COLUMNS = `
  h.id,
  to_char(h.harvest_date, 'YYYY-MM-DD') AS harvest_date,
  h.fish_count,
  h.weight_kg,
  h.pond_location,
  h.notes,
  h.created_by,
  cu.name AS created_by_name,
  h.updated_by,
  uu.name AS updated_by_name,
  h.created_at,
  h.updated_at
`;

function buildHarvestWhereClause(query: {
  dateFrom?: string;
  dateTo?: string;
  pondLocation?: string;
}): { whereClause: string; values: unknown[] } {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (query.dateFrom) {
    values.push(query.dateFrom);
    conditions.push(`h.harvest_date >= $${values.length}::date`);
  }

  if (query.dateTo) {
    values.push(query.dateTo);
    conditions.push(`h.harvest_date <= $${values.length}::date`);
  }

  const pondFilter = query.pondLocation?.trim();
  if (pondFilter) {
    values.push(`%${escapeIlikePattern(pondFilter)}%`);
    conditions.push(`h.pond_location ILIKE $${values.length} ESCAPE '\\'`);
  }

  return {
    whereClause:
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    values,
  };
}

export class HarvestRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async create(
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<HarvestRecord> {
    const id = randomUUID();
    const result = await this.db.query<DbHarvestRow>(
      `WITH inserted AS (
         INSERT INTO harvests (
           id,
           harvest_date,
           fish_count,
           weight_kg,
           pond_location,
           notes,
           created_by,
           updated_by
         )
         VALUES ($1, $2::date, $3, $4, $5, $6, $7, $7)
         RETURNING id, harvest_date, fish_count, weight_kg, pond_location,
                   notes, created_by, updated_by, created_at, updated_at
       )
       SELECT ${HARVEST_SELECT_COLUMNS}
       FROM inserted h
       JOIN users cu ON cu.id = h.created_by
       JOIN users uu ON uu.id = h.updated_by`,
      [
        id,
        input.harvestDate,
        input.fishCount,
        input.weightKg.toFixed(2),
        input.pondLocation,
        input.notes,
        adminUserId,
      ],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Gagal menyimpan catatan panen.');
    }
    return mapHarvest(row);
  }

  async updateById(
    id: string,
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<HarvestRecord | null> {
    const result = await this.db.query<DbHarvestRow>(
      `WITH updated AS (
         UPDATE harvests
         SET harvest_date = $2::date,
             fish_count = $3,
             weight_kg = $4,
             pond_location = $5,
             notes = $6,
             updated_by = $7,
             updated_at = now()
         WHERE id = $1
         RETURNING id, harvest_date, fish_count, weight_kg, pond_location,
                   notes, created_by, updated_by, created_at, updated_at
       )
       SELECT ${HARVEST_SELECT_COLUMNS}
       FROM updated h
       JOIN users cu ON cu.id = h.created_by
       JOIN users uu ON uu.id = h.updated_by`,
      [
        id,
        input.harvestDate,
        input.fishCount,
        input.weightKg.toFixed(2),
        input.pondLocation,
        input.notes,
        adminUserId,
      ],
    );

    const row = result.rows[0];
    return row ? mapHarvest(row) : null;
  }

  async deleteById(id: string): Promise<boolean> {
    const result = await this.db.query<{ id: string }>(
      `DELETE FROM harvests
       WHERE id = $1
       RETURNING id`,
      [id],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async *streamForExport(
    query: {
      dateFrom?: string;
      dateTo?: string;
      pondLocation?: string;
    },
    batchSize = 500,
  ): AsyncGenerator<HarvestRecord[], void, void> {
    const { whereClause, values } = buildHarvestWhereClause(query);
    const sql = `SELECT ${HARVEST_SELECT_COLUMNS}
                 FROM harvests h
                 JOIN users cu ON cu.id = h.created_by
                 JOIN users uu ON uu.id = h.updated_by
                 ${whereClause}
                 ORDER BY h.harvest_date DESC, h.created_at DESC, h.id DESC`;
    for await (const batch of streamPgCursor<DbHarvestRow>(
      this.db,
      sql,
      values,
      batchSize,
    )) {
      yield batch.map(mapHarvest);
    }
  }

  async list(query: ListHarvestsQuery): Promise<{
    harvests: HarvestRecord[];
    summary: HarvestSummary;
    pagination: HarvestPagination;
  }> {
    const { whereClause, values } = buildHarvestWhereClause(query);
    const limitParam = values.length + 1;
    const pageParam = values.length + 2;

    const result = await this.db.query<DbHarvestListAggregateRow>(
      `WITH filtered AS (
         SELECT h.id, h.harvest_date, h.fish_count, h.weight_kg,
                h.pond_location, h.notes, h.created_by, h.updated_by,
                h.created_at, h.updated_at
         FROM harvests h
         ${whereClause}
       ),
       agg AS (
         SELECT COUNT(*)::integer AS total,
                GREATEST(1, CEIL(COUNT(*)::numeric / $${limitParam}))::integer AS total_pages,
                COALESCE(ROUND(SUM(weight_kg) * 100), 0)::text AS total_weight_hundredths,
                COALESCE(SUM(fish_count), 0)::text AS total_fish_count
         FROM filtered
       ),
       ranked AS (
         SELECT f.id,
                to_char(f.harvest_date, 'YYYY-MM-DD') AS harvest_date,
                f.fish_count,
                f.weight_kg,
                f.pond_location,
                f.notes,
                f.created_by,
                cu.name AS created_by_name,
                f.updated_by,
                uu.name AS updated_by_name,
                to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
                to_char(f.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at,
                ROW_NUMBER() OVER (ORDER BY f.harvest_date DESC, f.created_at DESC, f.id DESC) AS rn
         FROM filtered f
         JOIN users cu ON cu.id = f.created_by
         JOIN users uu ON uu.id = f.updated_by
       ),
       paged AS (
         SELECT r.id,
                r.harvest_date,
                r.fish_count,
                r.weight_kg,
                r.pond_location,
                r.notes,
                r.created_by,
                r.created_by_name,
                r.updated_by,
                r.updated_by_name,
                r.created_at,
                r.updated_at
         FROM ranked r
         CROSS JOIN agg a
         WHERE r.rn > (LEAST($${pageParam}::integer, a.total_pages) - 1) * $${limitParam}
           AND r.rn <= LEAST($${pageParam}::integer, a.total_pages) * $${limitParam}
         ORDER BY r.rn ASC
       )
       SELECT a.total,
              a.total_pages,
              LEAST($${pageParam}::integer, a.total_pages) AS effective_page,
              a.total_weight_hundredths,
              a.total_fish_count,
              COALESCE((SELECT json_agg(p) FROM paged p), '[]'::json) AS rows
       FROM agg a`,
      [...values, query.limit, query.page],
    );

    const row = result.rows[0];
    const totalWeightHundredths = parseSafeWhole(
      row?.total_weight_hundredths ?? '0',
    );
    const totalFishCount = parseSafeWhole(row?.total_fish_count ?? '0');

    return {
      harvests: (row?.rows ?? []).map(mapHarvest),
      summary: {
        totalHarvestedWeightKg: totalWeightHundredths / 100,
        totalHarvestedFishCount: totalFishCount,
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
