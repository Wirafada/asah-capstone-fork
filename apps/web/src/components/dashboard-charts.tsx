import { useState } from 'react';
import { Info } from 'lucide-react';
import type {
  DashboardCashInflowPoint,
  DashboardPickupBreakdownItem,
  SeriesGranularity,
} from '@/api/dashboard';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import {
  formatDateRangeLabel,
  formatKg,
  formatRupiah,
  formatRupiahDigits,
  PICKUP_METHOD_LABELS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const SERIES_TITLE_BY_GRANULARITY: Record<SeriesGranularity, string> = {
  day: 'Tren Kas Masuk Harian (Rp)',
  week: 'Tren Kas Masuk Mingguan (Rp)',
  month: 'Tren Kas Masuk Bulanan (Rp)',
};

export function CashInflowTrendCard({
  totalCashInflowIdr,
  periodSubtitle,
  dateFrom,
  dateTo,
  seriesGranularity,
  series,
}: {
  totalCashInflowIdr: number;
  periodSubtitle: string;
  dateFrom: string;
  dateTo: string;
  seriesGranularity: SeriesGranularity;
  series: DashboardCashInflowPoint[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const maxValue = series.reduce(
    (max, point) => Math.max(max, point.cashInflowIdr),
    0,
  );
  const latestNonZeroIndex = series.reduce(
    (found, point, idx) => (point.cashInflowIdr > 0 ? idx : found),
    series.length - 1,
  );
  const showAllBarValues = series.length <= 7;
  const activePoint = series.find((point) => point.key === selectedKey) ?? null;

  return (
    <Card className="gap-4 p-5 md:p-6">
      <h2 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
        {SERIES_TITLE_BY_GRANULARITY[seriesGranularity]}
      </h2>

      <div className="flex flex-wrap items-baseline gap-3">
        <span className="font-mono text-[22px] font-semibold tracking-tight text-foreground">
          {formatRupiah(totalCashInflowIdr)}
        </span>
        <span className="text-[13px] leading-[1.6] text-muted-foreground">
          {periodSubtitle}
        </span>
      </div>

      {series.length === 0 ? (
        <div className="flex min-h-[200px] items-center justify-center rounded-[var(--radius-control)] border border-dashed border-border text-sm text-muted-foreground">
          Belum ada data penjualan pada periode ini.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto pb-1">
            <div
              role="group"
              aria-label={SERIES_TITLE_BY_GRANULARITY[seriesGranularity]}
              className="flex min-h-[220px] min-w-0 items-end gap-2 border-b border-border pt-8 sm:gap-3"
            >
              {series.map((point, index) => {
                const heightPx =
                  maxValue > 0 && point.cashInflowIdr > 0
                    ? Math.max(
                        12,
                        Math.round((point.cashInflowIdr / maxValue) * 168),
                      )
                    : 4;
                const isLatest =
                  point.cashInflowIdr > 0 && index === latestNonZeroIndex;
                const isSelected = activePoint?.key === point.key;
                const isHighlighted = isSelected || (!activePoint && isLatest);
                const valueText = formatRupiahDigits(point.cashInflowIdr);

                return (
                  <button
                    key={point.key}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${point.label}: ${formatRupiah(point.cashInflowIdr)} (${point.transactionCount} transaksi)`}
                    onClick={() =>
                      setSelectedKey((prev) =>
                        prev === point.key ? null : point.key,
                      )
                    }
                    className="group flex min-w-11 flex-1 cursor-pointer flex-col items-center justify-end gap-2 rounded-t-[var(--radius-control)] pb-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'font-mono text-[9px] leading-none whitespace-nowrap text-foreground transition-opacity',
                        showAllBarValues || isSelected
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
                      )}
                    >
                      {valueText}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{ height: `${heightPx}px` }}
                      className={cn(
                        'block w-full rounded-t-sm transition-colors',
                        point.cashInflowIdr === 0
                          ? 'bg-muted'
                          : isHighlighted
                            ? 'bg-primary'
                            : 'bg-accent group-hover:bg-primary/40',
                      )}
                    />
                    <span
                      aria-hidden="true"
                      className="font-mono text-[10px] leading-none whitespace-nowrap text-foreground"
                    >
                      <span className="sm:hidden">{point.compactLabel}</span>
                      <span className="hidden sm:inline">
                        {point.shortLabel}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <table className="sr-only">
            <caption>{SERIES_TITLE_BY_GRANULARITY[seriesGranularity]}</caption>
            <thead>
              <tr>
                <th scope="col">Periode</th>
                <th scope="col">Kas Masuk</th>
                <th scope="col">Jumlah Transaksi</th>
              </tr>
            </thead>
            <tbody>
              {series.map((point) => (
                <tr key={point.key}>
                  <td>{point.label}</td>
                  <td>{formatRupiah(point.cashInflowIdr)}</td>
                  <td>{point.transactionCount} transaksi</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
          {formatDateRangeLabel(dateFrom, dateTo)} • hanya transaksi selesai
        </p>
        {activePoint && (
          <p
            aria-live="polite"
            className="font-mono text-xs font-medium text-foreground"
          >
            {activePoint.label}: {formatRupiah(activePoint.cashInflowIdr)} (
            {activePoint.transactionCount} transaksi)
          </p>
        )}
      </div>
    </Card>
  );
}

export function PickupMethodCard({
  breakdown,
}: {
  breakdown: DashboardPickupBreakdownItem[];
}) {
  return (
    <Card className="gap-4 p-5 md:p-6">
      <h2 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
        Metode Pengambilan
      </h2>

      <div className="grid gap-4">
        {breakdown.map((item) => {
          const label = PICKUP_METHOD_LABELS[item.pickupMethod];
          return (
            <div key={item.pickupMethod} className="grid gap-2">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="text-foreground">{label}</span>
                <span className="font-mono text-foreground">
                  {item.percentage}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${label}: ${item.percentage}% (${item.count} transaksi)`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={item.percentage}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  style={{ width: `${item.percentage}%` }}
                  className="h-full rounded-full bg-primary transition-[width]"
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function HarvestVsRestockCard({
  harvestedWeightKg,
  harvestedFishCount,
  restockedWeightKg,
  restockedFishCount,
}: {
  harvestedWeightKg: number;
  harvestedFishCount: number;
  restockedWeightKg: number;
  restockedFishCount: number;
}) {
  return (
    <Card className="gap-4 p-5 md:p-6">
      <h2 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
        Panen vs Stok Masuk
      </h2>

      <div className="grid gap-1">
        <span className="text-[13px] leading-[1.6] text-muted-foreground">
          Total Panen Kolam
        </span>
        <span className="font-mono text-[22px] font-semibold tracking-tight text-foreground">
          {formatKg(harvestedWeightKg)} kg
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {harvestedFishCount.toLocaleString('id-ID')} ekor
        </span>
      </div>

      <div className="grid gap-1">
        <span className="text-[13px] leading-[1.6] text-muted-foreground">
          Dimasukkan ke Stok Jual
        </span>
        <span className="font-mono text-[22px] font-semibold tracking-tight text-foreground">
          {formatKg(restockedWeightKg)} kg
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {restockedFishCount.toLocaleString('id-ID')} ekor
        </span>
      </div>

      <Alert variant="info">
        <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
        <span>
          Hanya ikan yang lolos sortir dimasukkan secara manual ke stok jual.
        </span>
      </Alert>
    </Card>
  );
}
