import { useEffect, useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Fish, LoaderCircle, Plus, Waves } from 'lucide-react';
import {
  describeDashboardError,
  fetchDashboardSummary,
  type DashboardSummary,
} from '@/api/dashboard';
import {
  CashInflowTrendCard,
  HarvestVsRestockCard,
  PickupMethodCard,
} from '@/components/dashboard-charts';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdminProduct } from '@/hooks/use-admin-product';
import {
  formatDateRangeLabel,
  formatKg,
  formatRupiah,
  getJakartaDateRangePreset,
  getTodayJakartaYmd,
} from '@/lib/format';
import { cn } from '@/lib/utils';

type DashboardPeriodKey = 'today' | '7d' | '30d' | 'month' | 'custom';

const PERIOD_OPTIONS: { key: DashboardPeriodKey; label: string }[] = [
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: 'month', label: 'Bulan Ini' },
  { key: 'custom', label: 'Kustom' },
];

const PERIOD_SUBTITLES: Record<
  Exclude<DashboardPeriodKey, 'custom'>,
  string
> = {
  today: 'hari ini',
  '7d': '7 hari terakhir',
  '30d': '30 hari terakhir',
  month: 'bulan ini',
};

function computePeriodSubtitle(
  preset: DashboardPeriodKey,
  dateFrom: string,
  dateTo: string,
): string {
  return preset === 'custom'
    ? formatDateRangeLabel(dateFrom, dateTo)
    : PERIOD_SUBTITLES[preset];
}

export function DashboardPage() {
  const { product, setDashboardPeriod } = useAdminProduct();
  const initialRange = useMemo(() => getJakartaDateRangePreset('7d'), []);
  const [todayYmd, setTodayYmd] = useState(() => getTodayJakartaYmd());
  const [activePreset, setActivePreset] = useState<DashboardPeriodKey>('7d');
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [customOpen, setCustomOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(initialRange.dateFrom);
  const [draftTo, setDraftTo] = useState(initialRange.dateTo);
  const [customError, setCustomError] = useState<string | null>(null);

  const [resolvedSummary, setResolvedSummary] = useState<{
    data: DashboardSummary;
    subtitle: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const customFromId = useId();
  const customToId = useId();

  useEffect(() => {
    const syncToday = () => {
      const freshToday = getTodayJakartaYmd();
      setTodayYmd((prev) => (prev === freshToday ? prev : freshToday));
    };
    const interval = window.setInterval(syncToday, 60_000);
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, []);

  useEffect(() => {
    setDashboardPeriod({ dateFrom, dateTo });
    return () => {
      setDashboardPeriod(null);
    };
  }, [dateFrom, dateTo, setDashboardPeriod]);

  const queryKey = useMemo(
    () => JSON.stringify({ dateFrom, dateTo, refreshTick }),
    [dateFrom, dateTo, refreshTick],
  );
  const pendingSubtitle = computePeriodSubtitle(activePreset, dateFrom, dateTo);

  useEffect(() => {
    const controller = new AbortController();

    void fetchDashboardSummary({ dateFrom, dateTo }, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setResolvedSummary({ data, subtitle: pendingSubtitle });
        setError(null);
        setResolvedQueryKey(queryKey);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setError(describeDashboardError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [dateFrom, dateTo, pendingSubtitle, queryKey]);

  const loading = resolvedQueryKey !== queryKey;
  const summary = resolvedSummary?.data ?? null;

  function selectPreset(preset: DashboardPeriodKey) {
    if (preset === 'custom') {
      setDraftFrom(dateFrom);
      setDraftTo(dateTo);
      setCustomError(null);
      setCustomOpen((prev) => !prev || activePreset !== 'custom');
      return;
    }
    const freshToday = getTodayJakartaYmd();
    setTodayYmd(freshToday);
    const range = getJakartaDateRangePreset(preset);
    setActivePreset(preset);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
    setCustomOpen(false);
    setCustomError(null);
  }

  function applyCustomRange() {
    const freshToday = getTodayJakartaYmd();
    setTodayYmd(freshToday);
    if (!draftFrom || !draftTo) {
      setCustomError('Pilih tanggal mulai dan tanggal akhir.');
      return;
    }
    if (draftFrom > draftTo) {
      setCustomError('Tanggal mulai tidak boleh melebihi tanggal akhir.');
      return;
    }
    if (draftFrom > freshToday || draftTo > freshToday) {
      setCustomError('Tanggal filter tidak boleh melebihi hari ini.');
      return;
    }
    setCustomError(null);
    setActivePreset('custom');
    setDateFrom(draftFrom);
    setDateTo(draftTo);
    setCustomOpen(false);
  }

  const isOutOfStock = summary
    ? summary.stockSnapshot.availableWeightKg <= 0 ||
      summary.stockSnapshot.availableFishCount <= 0
    : !product ||
      product.availableWeightKg <= 0 ||
      product.availableFishCount <= 0;

  return (
    <div className="grid gap-6">
      <div className="grid gap-5">
        <div className="grid gap-2">
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
            Ringkasan usaha
          </h1>
          <p className="text-sm leading-[1.6] text-muted-foreground">
            Pantau penjualan, persediaan, dan kesehatan ikan Anda.
          </p>
        </div>

        <div className="grid gap-3">
          <div
            role="group"
            aria-label="Filter periode ringkasan"
            className="flex flex-wrap gap-1 rounded-[var(--radius-control)] bg-muted p-1"
          >
            {PERIOD_OPTIONS.map((option) => {
              const isSelected = activePreset === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => selectPreset(option.key)}
                  className={cn(
                    'min-h-11 cursor-pointer rounded-[var(--radius-control)] px-3 text-xs font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                    isSelected
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-foreground hover:bg-card/60',
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {customOpen && (
            <Card className="gap-3 p-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <div className="grid gap-1.5">
                  <Label htmlFor={customFromId}>Dari Tanggal</Label>
                  <Input
                    id={customFromId}
                    type="date"
                    max={todayYmd}
                    value={draftFrom}
                    onChange={(e) => {
                      setDraftFrom(e.target.value);
                      setCustomError(null);
                    }}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={customToId}>Sampai Tanggal</Label>
                  <Input
                    id={customToId}
                    type="date"
                    max={todayYmd}
                    value={draftTo}
                    onChange={(e) => {
                      setDraftTo(e.target.value);
                      setCustomError(null);
                    }}
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setCustomOpen(false);
                      setCustomError(null);
                    }}
                  >
                    Batal
                  </Button>
                  <Button type="button" onClick={applyCustomRange}>
                    Terapkan
                  </Button>
                </div>
              </div>
              {customError && (
                <p role="alert" className="text-[13px] text-destructive">
                  {customError}
                </p>
              )}
            </Card>
          )}
        </div>
      </div>

      {error && (
        <Alert
          variant="warning"
          className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 sm:min-h-9"
            onClick={() => {
              setError(null);
              setRefreshTick((t) => t + 1);
            }}
          >
            Muat ulang
          </Button>
        </Alert>
      )}

      {summary?.stockSnapshot.isLowStock && (
        <Alert
          variant="warning"
          className="flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 size-[18px] shrink-0"
              aria-hidden="true"
            />
            <span>
              Stok siap jual menipis (
              {formatKg(summary.stockSnapshot.availableWeightKg)} kg tersisa
              dari batas minimum{' '}
              {formatKg(summary.stockSnapshot.lowStockThresholdKg)} kg).
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            asChild
            className="min-h-11 shrink-0 sm:min-h-9"
          >
            <Link to="/dashboard/inventory?action=restock">Tambah Stok</Link>
          </Button>
        </Alert>
      )}

      {loading && !summary ? (
        <Card className="flex-row items-center gap-3 p-6 text-sm text-muted-foreground">
          <LoaderCircle
            className="size-5 animate-spin text-primary"
            aria-hidden="true"
          />
          <span>Memuat ringkasan usaha…</span>
        </Card>
      ) : resolvedSummary ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Total Kas Masuk
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatRupiah(resolvedSummary.data.sales.totalCashInflowIdr)}
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.sales.completedCount.toLocaleString(
                  'id-ID',
                )}{' '}
                transaksi selesai
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Ikan Terjual
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatKg(resolvedSummary.data.sales.totalSoldWeightKg)} kg
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.sales.totalSoldFishCount.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor • rata-rata{' '}
                {resolvedSummary.data.sales.avgRealizedPricePerKgIdr > 0
                  ? `${formatRupiah(resolvedSummary.data.sales.avgRealizedPricePerKgIdr)}/kg`
                  : '—'}
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Stok Siap Jual Saat Ini
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-foreground md:text-2xl">
                {formatKg(resolvedSummary.data.stockSnapshot.availableWeightKg)}{' '}
                kg
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                {resolvedSummary.data.stockSnapshot.availableFishCount.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor hidup di kolam jual
              </span>
            </Card>

            <Card className="gap-4 p-5 md:p-6">
              <span className="text-[13px] leading-[1.6] text-muted-foreground">
                Kematian Ikan (Kerugian)
              </span>
              <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] text-kematian-text md:text-xl">
                {formatKg(resolvedSummary.data.mortality.mortalityWeightKg)} kg
                •{' '}
                {resolvedSummary.data.mortality.mortalityFishCount.toLocaleString(
                  'id-ID',
                )}{' '}
                ekor
              </span>
              <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
                Estimasi potensi hilang:{' '}
                {formatRupiah(
                  resolvedSummary.data.mortality.estimatedMortalityLossIdr,
                )}
              </span>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.7fr_1fr]">
            <CashInflowTrendCard
              totalCashInflowIdr={resolvedSummary.data.sales.totalCashInflowIdr}
              periodSubtitle={resolvedSummary.subtitle}
              dateFrom={resolvedSummary.data.period.dateFrom}
              dateTo={resolvedSummary.data.period.dateTo}
              seriesGranularity={resolvedSummary.data.period.seriesGranularity}
              series={resolvedSummary.data.sales.cashInflowSeries}
            />

            <div className="grid content-start gap-4">
              <PickupMethodCard
                breakdown={resolvedSummary.data.sales.pickupBreakdown}
              />
              <HarvestVsRestockCard
                harvestedWeightKg={
                  resolvedSummary.data.harvestVsRestock.harvestedWeightKg
                }
                harvestedFishCount={
                  resolvedSummary.data.harvestVsRestock.harvestedFishCount
                }
                restockedWeightKg={
                  resolvedSummary.data.harvestVsRestock.restockedWeightKg
                }
                restockedFishCount={
                  resolvedSummary.data.harvestVsRestock.restockedFishCount
                }
              />
            </div>
          </div>
        </>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Button asChild className="w-full justify-center">
          <Link to="/dashboard/transactions?action=create">
            <Plus aria-hidden="true" />
            Catat Transaksi
          </Link>
        </Button>
        <Button variant="outline" asChild className="w-full justify-center">
          <Link to="/dashboard/inventory?action=restock">
            <Plus aria-hidden="true" />
            Tambah Stok Jual
          </Link>
        </Button>
        <Button variant="outline" asChild className="w-full justify-center">
          <Link to="/dashboard/harvests?action=create">
            <Waves aria-hidden="true" />
            Catat Panen
          </Link>
        </Button>
        {isOutOfStock ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="w-full justify-center"
          >
            <Fish aria-hidden="true" />
            Catat Ikan Mati
          </Button>
        ) : (
          <Button variant="outline" asChild className="w-full justify-center">
            <Link to="/dashboard/inventory?action=mortality">
              <Fish aria-hidden="true" />
              Catat Ikan Mati
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
