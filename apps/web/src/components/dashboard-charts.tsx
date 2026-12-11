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
  hari: 'Tren Kas Masuk Harian (Rp)',
  minggu: 'Tren Kas Masuk Mingguan (Rp)',
  bulan: 'Tren Kas Masuk Bulanan (Rp)',
};

export function CashInflowTrendCard({
  total_rp,
  periodSubtitle,
  tanggal_mulai,
  tanggal_akhir,
  granularitas_seri,
  series,
}: {
  total_rp: number;
  periodSubtitle: string;
  tanggal_mulai: string;
  tanggal_akhir: string;
  granularitas_seri: SeriesGranularity;
  series: DashboardCashInflowPoint[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const maxValue = series.reduce(
    (max, point) => Math.max(max, point.total_rp),
    0,
  );
  const latestNonZeroIndex = series.reduce(
    (found, point, idx) => (point.total_rp > 0 ? idx : found),
    series.length - 1,
  );
  const showAllBarValues = series.length <= 7;
  const activePoint =
    series.find((point) => point.kunci === selectedKey) ?? null;

  return (
    <Card className="gap-4 p-5 md:p-6">
      <h2 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
        {SERIES_TITLE_BY_GRANULARITY[granularitas_seri]}
      </h2>

      <div className="flex flex-wrap items-baseline gap-3">
        <span className="font-mono text-[22px] font-semibold tracking-tight text-foreground">
          {formatRupiah(total_rp)}
        </span>
        <span className="text-[13px] leading-[1.6] text-muted-foreground">
          {periodSubtitle}
        </span>
      </div>

      {series.length === 0 ? (
        <div className="flex min-h-[200px] flex-1 items-center justify-center rounded-[var(--radius-control)] border border-dashed border-border text-sm text-muted-foreground">
          Belum ada data penjualan pada periode ini.
        </div>
      ) : (
        <>
          <div className="flex flex-1 flex-col overflow-x-auto pb-1">
            <div
              role="group"
              aria-label={SERIES_TITLE_BY_GRANULARITY[granularitas_seri]}
              className="flex min-h-[220px] min-w-0 flex-1 items-stretch gap-2 border-b border-border pt-6 sm:gap-3"
            >
              {series.map((point, index) => {
                const heightPct =
                  maxValue > 0 && point.total_rp > 0
                    ? Math.max(8, Math.round((point.total_rp / maxValue) * 100))
                    : null;
                const isLatest =
                  point.total_rp > 0 && index === latestNonZeroIndex;
                const isSelected = activePoint?.kunci === point.kunci;
                const isHighlighted = isSelected || (!activePoint && isLatest);
                const valueText = formatRupiahDigits(point.total_rp);

                return (
                  <button
                    key={point.kunci}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${point.label}: ${formatRupiah(point.total_rp)} (${point.jumlah_transaksi} transaksi)`}
                    onClick={() =>
                      setSelectedKey((prev) =>
                        prev === point.kunci ? null : point.kunci,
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
                      className="relative min-h-[140px] w-full flex-1"
                    >
                      <span
                        style={{
                          height: heightPct !== null ? `${heightPct}%` : '4px',
                        }}
                        className={cn(
                          'absolute inset-x-0 bottom-0 block w-full rounded-t-sm transition-colors',
                          point.total_rp === 0
                            ? 'bg-muted'
                            : isHighlighted
                              ? 'bg-primary'
                              : 'bg-accent group-hover:bg-primary/40',
                        )}
                      />
                    </span>
                    <span
                      aria-hidden="true"
                      className="font-mono text-[10px] leading-none whitespace-nowrap text-foreground"
                    >
                      <span className="sm:hidden">{point.label_ringkas}</span>
                      <span className="hidden sm:inline">
                        {point.label_singkat}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <table className="sr-only">
            <caption>{SERIES_TITLE_BY_GRANULARITY[granularitas_seri]}</caption>
            <thead>
              <tr>
                <th scope="col">Periode</th>
                <th scope="col">Kas Masuk</th>
                <th scope="col">Jumlah Transaksi</th>
              </tr>
            </thead>
            <tbody>
              {series.map((point) => (
                <tr key={point.kunci}>
                  <td>{point.label}</td>
                  <td>{formatRupiah(point.total_rp)}</td>
                  <td>{point.jumlah_transaksi} transaksi</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
          {formatDateRangeLabel(tanggal_mulai, tanggal_akhir)} • hanya transaksi
          selesai
        </p>
        {activePoint && (
          <p
            aria-live="polite"
            className="font-mono text-xs font-medium text-foreground"
          >
            {activePoint.label}: {formatRupiah(activePoint.total_rp)} (
            {activePoint.jumlah_transaksi} transaksi)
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
          const label = PICKUP_METHOD_LABELS[item.metode_pengambilan];
          return (
            <div key={item.metode_pengambilan} className="grid gap-2">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="text-foreground">{label}</span>
                <span className="font-mono text-foreground">
                  {item.persentase}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={`${label}: ${item.persentase}% (${item.jumlah} transaksi)`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={item.persentase}
                className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  style={{ width: `${item.persentase}%` }}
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
  panen_berat_kg,
  panen_ekor,
  masuk_berat_kg,
  masuk_ekor,
}: {
  panen_berat_kg: number;
  panen_ekor: number;
  masuk_berat_kg: number;
  masuk_ekor: number;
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
          {formatKg(panen_berat_kg)} kg
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {panen_ekor.toLocaleString('id-ID')} ekor
        </span>
      </div>

      <div className="grid gap-1">
        <span className="text-[13px] leading-[1.6] text-muted-foreground">
          Dimasukkan ke Stok Jual
        </span>
        <span className="font-mono text-[22px] font-semibold tracking-tight text-foreground">
          {formatKg(masuk_berat_kg)} kg
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {masuk_ekor.toLocaleString('id-ID')} ekor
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
