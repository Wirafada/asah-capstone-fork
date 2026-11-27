import type { Pool } from 'pg';
import { HttpError } from '../middleware/error-handler.js';
import {
  DashboardRepository,
  type DashboardDailySeriesAggRow,
  type DashboardPickupAggRow,
} from '../repositories/dashboard.repository.js';
import { ProductRepository } from '../repositories/product.repository.js';
import {
  diffCalendarDaysInclusive,
  getTodayJakartaYmd,
  MAX_DASHBOARD_SPAN_DAYS,
  MIN_DASHBOARD_DATE,
} from '../validation/common.js';
import type { DashboardSummaryQuery } from '../validation/dashboard.js';
import {
  PICKUP_METHODS,
  type PickupMethod,
} from '../validation/transaction.js';

export type SeriesGranularity = 'day' | 'week' | 'month';

export interface DashboardPickupBreakdownItem {
  pickupMethod: PickupMethod;
  count: number;
  percentage: number;
  weightKg: number;
  cashInflowIdr: number;
}

export interface DashboardCashInflowPoint {
  key: string;
  label: string;
  shortLabel: string;
  compactLabel: string;
  dateFrom: string;
  dateTo: string;
  cashInflowIdr: number;
  transactionCount: number;
}

export interface DashboardSummary {
  period: {
    dateFrom: string;
    dateTo: string;
    seriesGranularity: SeriesGranularity;
  };
  stockSnapshot: {
    availableWeightKg: number;
    availableFishCount: number;
    lowStockThresholdKg: number;
    isLowStock: boolean;
    currentPricePerKgIdr: number;
  };
  sales: {
    completedCount: number;
    totalCashInflowIdr: number;
    totalSoldWeightKg: number;
    totalSoldFishCount: number;
    avgRealizedPricePerKgIdr: number;
    pickupBreakdown: DashboardPickupBreakdownItem[];
    cashInflowSeries: DashboardCashInflowPoint[];
  };
  mortality: {
    eventCount: number;
    mortalityWeightKg: number;
    mortalityFishCount: number;
    estimatedMortalityLossIdr: number;
  };
  harvestVsRestock: {
    harvestedWeightKg: number;
    harvestedFishCount: number;
    restockedWeightKg: number;
    restockedFishCount: number;
  };
}

export interface DashboardService {
  getSummary(query: DashboardSummaryQuery): Promise<DashboardSummary>;
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function parseYmdToUtc(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(0);
  dt.setUTCFullYear(y!, m! - 1, d!);
  dt.setUTCHours(0, 0, 0, 0);
  return dt;
}

function formatUtcToYmd(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = parseYmdToUtc(ymd);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatUtcToYmd(dt);
}

function daysInUtcMonth(year: number, month: number): number {
  const dt = new Date(0);
  dt.setUTCFullYear(year, month, 0);
  dt.setUTCHours(0, 0, 0, 0);
  return dt.getUTCDate();
}

function formatYmdFromParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDayShort(ymd: string): string {
  const [, month, day] = ymd.split('-').map(Number);
  return `${day} ${SHORT_MONTHS_ID[(month ?? 1) - 1] ?? ''}`;
}

function formatDayFull(ymd: string): string {
  const [year, month, day] = ymd.split('-').map(Number);
  return `${day} ${SHORT_MONTHS_ID[(month ?? 1) - 1] ?? ''} ${year}`;
}

function formatRangeShort(fromYmd: string, toYmd: string): string {
  if (fromYmd === toYmd) return formatDayShort(fromYmd);
  const [fy, fm, fd] = fromYmd.split('-').map(Number);
  const [ty, tm, td] = toYmd.split('-').map(Number);
  if (fy === ty && fm === tm) {
    return `${fd}–${td} ${SHORT_MONTHS_ID[(tm ?? 1) - 1] ?? ''}`;
  }
  return `${fd} ${SHORT_MONTHS_ID[(fm ?? 1) - 1] ?? ''}–${td} ${SHORT_MONTHS_ID[(tm ?? 1) - 1] ?? ''}`;
}

function parseSafeWhole(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat dasbor melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

function computeBigIntWholeFromString(value: string): bigint {
  return BigInt(value);
}

/**
 * Allocate integer percentages summing to 100 via largest-remainder rounding.
 */
function buildPickupBreakdown(
  rows: DashboardPickupAggRow[],
  completedCount: number,
): DashboardPickupBreakdownItem[] {
  const byMethod = new Map(rows.map((row) => [row.pickupMethod, row]));
  const items = PICKUP_METHODS.map((method) => {
    const row = byMethod.get(method);
    const count = row?.count ?? 0;
    const weightHundredths = parseSafeWhole(row?.weightHundredths ?? '0');
    const cashInflowIdr = parseSafeWhole(row?.cashInflowIdr ?? '0');
    return {
      pickupMethod: method,
      count,
      percentage: 0,
      weightKg: weightHundredths / 100,
      cashInflowIdr,
    };
  });

  if (completedCount <= 0) {
    return items;
  }

  const exact = items.map((item, idx) => {
    const raw = (item.count * 100) / completedCount;
    const floor = Math.floor(raw);
    return { idx, floor, remainder: raw - floor };
  });
  let remaining = 100 - exact.reduce((sum, entry) => sum + entry.floor, 0);
  const ranked = [...exact].sort((a, b) => b.remainder - a.remainder);
  for (const entry of ranked) {
    if (remaining <= 0) break;
    entry.floor += 1;
    remaining -= 1;
  }
  for (const entry of exact) {
    items[entry.idx]!.percentage = entry.floor;
  }
  return items;
}

function buildCashInflowSeries(
  dailyRows: DashboardDailySeriesAggRow[],
  dateFrom: string,
  dateTo: string,
): {
  seriesGranularity: SeriesGranularity;
  cashInflowSeries: DashboardCashInflowPoint[];
} {
  const spanDays = diffCalendarDaysInclusive(dateFrom, dateTo);
  if (spanDays <= 14) {
    const dailyMap = new Map<
      string,
      { cashInflowIdr: number; count: number }
    >();
    for (const row of dailyRows) {
      dailyMap.set(row.date, {
        cashInflowIdr: parseSafeWhole(row.cashInflowIdr),
        count: row.transactionCount,
      });
    }

    const points: DashboardCashInflowPoint[] = [];
    for (let i = 0; i < spanDays; i++) {
      const ymd = addDaysYmd(dateFrom, i);
      const entry = dailyMap.get(ymd);
      const dayNumber = String(Number(ymd.slice(8, 10)));
      points.push({
        key: ymd,
        label: formatDayFull(ymd),
        shortLabel: formatDayShort(ymd),
        compactLabel: dayNumber,
        dateFrom: ymd,
        dateTo: ymd,
        cashInflowIdr: entry?.cashInflowIdr ?? 0,
        transactionCount: entry?.count ?? 0,
      });
    }
    return { seriesGranularity: 'day', cashInflowSeries: points };
  }

  if (spanDays <= 90) {
    const weekBuckets = new Map<
      number,
      { cashInflowIdr: number; count: number }
    >();
    for (const row of dailyRows) {
      if (row.date < dateFrom || row.date > dateTo) continue;
      const offsetDays = diffCalendarDaysInclusive(dateFrom, row.date) - 1;
      const weekIndex = Math.floor(offsetDays / 7);
      const existing = weekBuckets.get(weekIndex);
      const rowInflow = parseSafeWhole(row.cashInflowIdr);
      if (existing) {
        existing.cashInflowIdr += rowInflow;
        existing.count += row.transactionCount;
      } else {
        weekBuckets.set(weekIndex, {
          cashInflowIdr: rowInflow,
          count: row.transactionCount,
        });
      }
    }

    const bucketCount = Math.ceil(spanDays / 7);
    const points: DashboardCashInflowPoint[] = [];
    for (let weekIndex = 0; weekIndex < bucketCount; weekIndex++) {
      const bucketStart = addDaysYmd(dateFrom, weekIndex * 7);
      const rawEnd = addDaysYmd(bucketStart, 6);
      const bucketEnd = rawEnd <= dateTo ? rawEnd : dateTo;
      const bucket = weekBuckets.get(weekIndex);
      points.push({
        key: `${bucketStart}_${bucketEnd}`,
        label: `${formatRangeShort(bucketStart, bucketEnd)} ${bucketEnd.slice(0, 4)}`,
        shortLabel: formatRangeShort(bucketStart, bucketEnd),
        compactLabel: `M${weekIndex + 1}`,
        dateFrom: bucketStart,
        dateTo: bucketEnd,
        cashInflowIdr: bucket?.cashInflowIdr ?? 0,
        transactionCount: bucket?.count ?? 0,
      });
    }
    return { seriesGranularity: 'week', cashInflowSeries: points };
  }

  const monthBuckets = new Map<
    string,
    { cashInflowIdr: number; count: number }
  >();
  for (const row of dailyRows) {
    if (row.date < dateFrom || row.date > dateTo) continue;
    const monthKey = row.date.slice(0, 7);
    const existing = monthBuckets.get(monthKey);
    const rowInflow = parseSafeWhole(row.cashInflowIdr);
    if (existing) {
      existing.cashInflowIdr += rowInflow;
      existing.count += row.transactionCount;
    } else {
      monthBuckets.set(monthKey, {
        cashInflowIdr: rowInflow,
        count: row.transactionCount,
      });
    }
  }

  const startYear = Number(dateFrom.slice(0, 4));
  const startMonth = Number(dateFrom.slice(5, 7));
  const endYear = Number(dateTo.slice(0, 4));
  const endMonth = Number(dateTo.slice(5, 7));
  const points: DashboardCashInflowPoint[] = [];

  let year = startYear;
  let month = startMonth;
  while (year < endYear || (year === endYear && month <= endMonth)) {
    const monthKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    const bucketStart =
      year === startYear && month === startMonth
        ? dateFrom
        : formatYmdFromParts(year, month, 1);
    const bucketEnd =
      year === endYear && month === endMonth
        ? dateTo
        : formatYmdFromParts(year, month, daysInUtcMonth(year, month));
    const bucket = monthBuckets.get(monthKey);
    const monthLabel = SHORT_MONTHS_ID[month - 1] ?? String(month);
    points.push({
      key: monthKey,
      label: `${monthLabel} ${year}`,
      shortLabel: `${monthLabel} ${year}`,
      compactLabel: monthLabel,
      dateFrom: bucketStart,
      dateTo: bucketEnd,
      cashInflowIdr: bucket?.cashInflowIdr ?? 0,
      transactionCount: bucket?.count ?? 0,
    });
    if (month === 12) {
      year += 1;
      month = 1;
    } else {
      month += 1;
    }
  }
  return { seriesGranularity: 'month', cashInflowSeries: points };
}

function resolvePeriodBounds(query: DashboardSummaryQuery): {
  dateFrom: string;
  dateTo: string;
} {
  const today = getTodayJakartaYmd();
  if (!query.dateFrom && !query.dateTo) {
    return {
      dateFrom: addDaysYmd(today, -6),
      dateTo: today,
    };
  }
  const dateFrom = query.dateFrom ?? query.dateTo!;
  const dateTo = query.dateTo ?? today;
  if (dateFrom < MIN_DASHBOARD_DATE || dateTo < MIN_DASHBOARD_DATE) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Tanggal filter tidak boleh sebelum ${MIN_DASHBOARD_DATE}.`,
    );
  }
  if (dateFrom > today || dateTo > today) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Tanggal filter tidak boleh melebihi hari ini.',
    );
  }
  if (dateFrom > dateTo) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Tanggal mulai tidak boleh melebihi tanggal akhir.',
    );
  }
  if (diffCalendarDaysInclusive(dateFrom, dateTo) > MAX_DASHBOARD_SPAN_DAYS) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      `Rentang tanggal dasbor maksimal ${MAX_DASHBOARD_SPAN_DAYS} hari (5 tahun).`,
    );
  }
  return { dateFrom, dateTo };
}

export function createDashboardService(pool: Pool): DashboardService {
  return {
    async getSummary(query) {
      const { dateFrom, dateTo } = resolvePeriodBounds(query);
      const productRepo = new ProductRepository(pool);
      const product = await productRepo.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Produk belum tersedia. Jalankan seeder produk terlebih dahulu.',
        );
      }

      const dashboardRepo = new DashboardRepository(pool);
      const agg = await dashboardRepo.getSummaryAggregates({
        productId: product.id,
        dateFrom,
        dateTo,
      });

      const totalCashInflowIdr = parseSafeWhole(agg.sales.totalCashInflowIdr);
      const totalSoldWeightHundredths = computeBigIntWholeFromString(
        agg.sales.totalSoldWeightHundredths,
      );
      const avgRealizedPricePerKgIdr =
        totalSoldWeightHundredths > 0n
          ? Number(
              (BigInt(totalCashInflowIdr) * 100n +
                totalSoldWeightHundredths / 2n) /
                totalSoldWeightHundredths,
            )
          : 0;

      const mortalityWeightHundredths = computeBigIntWholeFromString(
        agg.mortality.mortalityWeightHundredths,
      );
      const estimatedMortalityLossBigInt =
        (mortalityWeightHundredths * BigInt(product.pricePerKgIdr) + 50n) /
        100n;
      if (estimatedMortalityLossBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error(
          'Estimasi kerugian kematian melebihi batas bilangan bulat aman.',
        );
      }

      const { seriesGranularity, cashInflowSeries } = buildCashInflowSeries(
        agg.dailySeries,
        dateFrom,
        dateTo,
      );

      return {
        period: {
          dateFrom,
          dateTo,
          seriesGranularity,
        },
        stockSnapshot: {
          availableWeightKg: product.availableWeightKg,
          availableFishCount: product.availableFishCount,
          lowStockThresholdKg: product.lowStockThresholdKg,
          isLowStock: product.availableWeightKg <= product.lowStockThresholdKg,
          currentPricePerKgIdr: product.pricePerKgIdr,
        },
        sales: {
          completedCount: agg.sales.completedCount,
          totalCashInflowIdr,
          totalSoldWeightKg: Number(totalSoldWeightHundredths) / 100,
          totalSoldFishCount: agg.sales.totalSoldFishCount,
          avgRealizedPricePerKgIdr,
          pickupBreakdown: buildPickupBreakdown(
            agg.pickupBreakdown,
            agg.sales.completedCount,
          ),
          cashInflowSeries,
        },
        mortality: {
          eventCount: agg.mortality.eventCount,
          mortalityWeightKg: Number(mortalityWeightHundredths) / 100,
          mortalityFishCount: agg.mortality.mortalityFishCount,
          estimatedMortalityLossIdr: Number(estimatedMortalityLossBigInt),
        },
        harvestVsRestock: {
          harvestedWeightKg:
            parseSafeWhole(agg.harvestVsRestock.harvestedWeightHundredths) /
            100,
          harvestedFishCount: agg.harvestVsRestock.harvestedFishCount,
          restockedWeightKg:
            parseSafeWhole(agg.harvestVsRestock.restockedWeightHundredths) /
            100,
          restockedFishCount: agg.harvestVsRestock.restockedFishCount,
        },
      };
    },
  };
}
