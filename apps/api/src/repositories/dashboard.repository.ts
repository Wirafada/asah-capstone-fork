import type { Pool, PoolClient } from 'pg';
import type { PickupMethod } from '../validation/transaction.js';

export interface DashboardSalesAggRow {
  completedCount: number;
  totalCashInflowIdr: string;
  totalSoldWeightHundredths: string;
  totalSoldFishCount: number;
}

export interface DashboardPickupAggRow {
  pickupMethod: PickupMethod;
  count: number;
  weightHundredths: string;
  cashInflowIdr: string;
}

export interface DashboardDailySeriesAggRow {
  date: string;
  cashInflowIdr: string;
  transactionCount: number;
}

export interface DashboardMortalityAggRow {
  eventCount: number;
  mortalityWeightHundredths: string;
  mortalityFishCount: number;
}

export interface DashboardHarvestVsRestockAggRow {
  harvestedWeightHundredths: string;
  harvestedFishCount: number;
  restockedWeightHundredths: string;
  restockedFishCount: number;
}

interface DbTxGroupingRow {
  is_daily_bucket: number;
  pickup_method: PickupMethod | null;
  tx_date: string | null;
  tx_count: number;
  weight_hundredths: string;
  cash_inflow_idr: string;
  fish_count: string;
}

interface DbMovementAggRow {
  mortality_event_count: number;
  mortality_weight_hundredths: string;
  mortality_fish_count: string;
  restocked_weight_hundredths: string;
  restocked_fish_count: string;
}

interface DbHarvestAggRow {
  harvested_weight_hundredths: string;
  harvested_fish_count: string;
}

function parseSafeInt(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat dasbor melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

export class DashboardRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async getSummaryAggregates(params: {
    productId: string;
    dateFrom: string;
    dateTo: string;
  }): Promise<{
    sales: DashboardSalesAggRow;
    pickupBreakdown: DashboardPickupAggRow[];
    dailySeries: DashboardDailySeriesAggRow[];
    mortality: DashboardMortalityAggRow;
    harvestVsRestock: DashboardHarvestVsRestockAggRow;
  }> {
    const [txGroupingResult, movementAggResult, harvestAggResult] =
      await Promise.all([
        this.db.query<DbTxGroupingRow>(
          `SELECT GROUPING(pickup_method)::integer AS is_daily_bucket,
                  pickup_method,
                  to_char(transaction_date, 'YYYY-MM-DD') AS tx_date,
                  COUNT(*)::integer AS tx_count,
                  COALESCE(ROUND(SUM(weight_kg) * 100), 0)::text AS weight_hundredths,
                  COALESCE(SUM(cash_inflow_idr), 0)::text AS cash_inflow_idr,
                  COALESCE(SUM(fish_count), 0)::text AS fish_count
           FROM transactions
           WHERE product_id = $1
             AND status = 'completed'
             AND transaction_date >= $2::date
             AND transaction_date <= $3::date
           GROUP BY GROUPING SETS ((pickup_method), (transaction_date))
           ORDER BY tx_date ASC NULLS LAST`,
          [params.productId, params.dateFrom, params.dateTo],
        ),
        this.db.query<DbMovementAggRow>(
          `SELECT
             COUNT(*) FILTER (WHERE reason = 'mortality')::integer AS mortality_event_count,
             COALESCE(ROUND(SUM(ABS(delta_weight_kg)) FILTER (WHERE reason = 'mortality') * 100), 0)::text AS mortality_weight_hundredths,
             COALESCE(SUM(ABS(delta_fish_count)) FILTER (WHERE reason = 'mortality'), 0)::text AS mortality_fish_count,
             COALESCE(ROUND(SUM(delta_weight_kg) FILTER (WHERE reason = 'restock') * 100), 0)::text AS restocked_weight_hundredths,
             COALESCE(SUM(delta_fish_count) FILTER (WHERE reason = 'restock'), 0)::text AS restocked_fish_count
           FROM inventory_movements
           WHERE product_id = $1
             AND reason IN ('mortality', 'restock')
             AND created_at >= ($2::date AT TIME ZONE 'Asia/Jakarta')
             AND created_at < (($3::date + 1) AT TIME ZONE 'Asia/Jakarta')`,
          [params.productId, params.dateFrom, params.dateTo],
        ),
        this.db.query<DbHarvestAggRow>(
          `SELECT COALESCE(ROUND(SUM(weight_kg) * 100), 0)::text AS harvested_weight_hundredths,
                  COALESCE(SUM(fish_count), 0)::text AS harvested_fish_count
           FROM harvests
           WHERE harvest_date >= $1::date
             AND harvest_date <= $2::date`,
          [params.dateFrom, params.dateTo],
        ),
      ]);

    const pickupBreakdown: DashboardPickupAggRow[] = [];
    const dailySeries: DashboardDailySeriesAggRow[] = [];
    let completedCount = 0;
    let totalCashInflowBigInt = 0n;
    let totalSoldWeightBigInt = 0n;
    let totalSoldFishCount = 0;

    for (const row of txGroupingResult.rows) {
      if (row.is_daily_bucket === 0 && row.pickup_method) {
        pickupBreakdown.push({
          pickupMethod: row.pickup_method,
          count: row.tx_count,
          weightHundredths: row.weight_hundredths,
          cashInflowIdr: row.cash_inflow_idr,
        });
        completedCount += row.tx_count;
        totalCashInflowBigInt += BigInt(row.cash_inflow_idr);
        totalSoldWeightBigInt += BigInt(row.weight_hundredths);
        totalSoldFishCount += parseSafeInt(row.fish_count);
      } else if (row.is_daily_bucket === 1 && row.tx_date) {
        dailySeries.push({
          date: row.tx_date,
          cashInflowIdr: row.cash_inflow_idr,
          transactionCount: row.tx_count,
        });
      }
    }

    if (!Number.isSafeInteger(totalSoldFishCount)) {
      throw new Error(
        'Nilai agregat dasbor melebihi batas bilangan bulat aman.',
      );
    }

    const movementRow = movementAggResult.rows[0];
    const harvestRow = harvestAggResult.rows[0];

    return {
      sales: {
        completedCount,
        totalCashInflowIdr: totalCashInflowBigInt.toString(),
        totalSoldWeightHundredths: totalSoldWeightBigInt.toString(),
        totalSoldFishCount,
      },
      pickupBreakdown,
      dailySeries,
      mortality: {
        eventCount: movementRow?.mortality_event_count ?? 0,
        mortalityWeightHundredths:
          movementRow?.mortality_weight_hundredths ?? '0',
        mortalityFishCount: parseSafeInt(
          movementRow?.mortality_fish_count ?? '0',
        ),
      },
      harvestVsRestock: {
        harvestedWeightHundredths:
          harvestRow?.harvested_weight_hundredths ?? '0',
        harvestedFishCount: parseSafeInt(
          harvestRow?.harvested_fish_count ?? '0',
        ),
        restockedWeightHundredths:
          movementRow?.restocked_weight_hundredths ?? '0',
        restockedFishCount: parseSafeInt(
          movementRow?.restocked_fish_count ?? '0',
        ),
      },
    };
  }
}
