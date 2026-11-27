import { apiClient } from './client';
import { describeApiError } from './error';
import type { PickupMethod } from './transaction';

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

export interface DashboardSummaryParams {
  dateFrom?: string;
  dateTo?: string;
}

export const describeDashboardError = describeApiError;

export async function fetchDashboardSummary(
  params: DashboardSummaryParams = {},
  signal?: AbortSignal,
): Promise<DashboardSummary> {
  const response = await apiClient.get<{ data: DashboardSummary }>(
    '/admin/dashboard/summary',
    {
      params: {
        ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
        ...(params.dateTo ? { dateTo: params.dateTo } : {}),
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}
