import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Fish,
  Info,
  LoaderCircle,
  Plus,
  Scale,
} from 'lucide-react';
import {
  describeInventoryError,
  fetchInventoryMovements,
  type InventoryMovement,
  type InventoryReason,
  type ManualMovementReason,
  type MovementPagination,
  type RecordMovementResult,
} from '@/api/inventory';
import { InventoryDialog } from '@/components/inventory-dialog';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAdminProduct } from '@/hooks/use-admin-product';
import {
  formatActualAverage,
  formatDateRangeLabel,
  formatKg,
  formatMovementTimestamp,
  formatSignedFish,
  formatSignedKg,
  getJakartaDateRangePreset,
} from '@/lib/format';

type BadgeVariant = ComponentProps<typeof Badge>['variant'];

const REASON_META: Record<
  InventoryReason,
  { label: string; badgeVariant: BadgeVariant }
> = {
  restock: { label: 'Masuk', badgeVariant: 'masuk' },
  sale: { label: 'Terjual', badgeVariant: 'terjual' },
  mortality: { label: 'Kematian', badgeVariant: 'kematian' },
  correction: { label: 'Koreksi', badgeVariant: 'koreksi' },
  void_reversal: { label: 'Batal Transaksi', badgeVariant: 'neutral' },
};

const FILTER_REASON_OPTIONS: { value: '' | InventoryReason; label: string }[] =
  [
    { value: '', label: 'Semua Alasan' },
    { value: 'restock', label: 'Masuk' },
    { value: 'mortality', label: 'Kematian' },
    { value: 'correction', label: 'Koreksi' },
    { value: 'sale', label: 'Terjual' },
    { value: 'void_reversal', label: 'Batal Transaksi' },
  ];

const LEGEND_ORDER: InventoryReason[] = [
  'restock',
  'sale',
  'mortality',
  'correction',
  'void_reversal',
];

const PAGE_LIMIT = 20;

function isManualReason(value: string | null): value is ManualMovementReason {
  return value === 'restock' || value === 'mortality' || value === 'correction';
}

export function InventoryPage() {
  const {
    product,
    loading: productLoading,
    error: productError,
    reload: reloadProduct,
    setProduct,
  } = useAdminProduct();
  const [searchParams, setSearchParams] = useSearchParams();

  const [reasonFilter, setReasonFilter] = useState<'' | InventoryReason>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [draftDateFrom, setDraftDateFrom] = useState<string>('');
  const [draftDateTo, setDraftDateTo] = useState<string>('');
  const [datePanelOpen, setDatePanelOpen] = useState(false);
  const [dateValidationError, setDateValidationError] = useState<string | null>(
    null,
  );
  const [page, setPage] = useState(1);

  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [pagination, setPagination] = useState<MovementPagination>({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
  });
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [resolvedQueryKey, setResolvedQueryKey] = useState('');

  const [localDialogMode, setLocalDialogMode] =
    useState<ManualMovementReason | null>(null);
  const [dialogSessionKey, setDialogSessionKey] = useState(0);
  const ledgerController = useRef<AbortController | null>(null);
  const datePopoverRef = useRef<HTMLDivElement>(null);
  const dateTriggerRef = useRef<HTMLButtonElement>(null);

  const isOutOfStock =
    !product ||
    product.availableWeightKg <= 0 ||
    product.availableFishCount <= 0;
  const actionParam = searchParams.get('action');
  const urlAction =
    isManualReason(actionParam) &&
    !(actionParam === 'mortality' && isOutOfStock)
      ? actionParam
      : null;
  const activeDialogMode = urlAction ?? localDialogMode;

  useEffect(() => {
    if (!datePanelOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDatePanelOpen(false);
        dateTriggerRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        datePopoverRef.current &&
        !datePopoverRef.current.contains(target)
      ) {
        setDatePanelOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [datePanelOpen]);

  const openActionDialog = useCallback((mode: ManualMovementReason) => {
    setLocalDialogMode(mode);
    setDialogSessionKey((key) => key + 1);
  }, []);

  const closeActionDialog = useCallback(() => {
    setLocalDialogMode(null);
    if (searchParams.has('action')) {
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleMovementSuccess = useCallback(
    (result: RecordMovementResult) => {
      setProduct(result.product);
      setLocalDialogMode(null);
      if (searchParams.has('action')) {
        const next = new URLSearchParams(searchParams);
        next.delete('action');
        setSearchParams(next, { replace: true });
      }
      setPage(1);
      setRefreshTick((tick) => tick + 1);
    },
    [searchParams, setProduct, setSearchParams],
  );

  const productId = product?.id ?? '';
  const queryKey = useMemo(
    () =>
      JSON.stringify({
        productId,
        reasonFilter,
        dateFrom,
        dateTo,
        page,
        refreshTick,
      }),
    [dateFrom, dateTo, page, productId, reasonFilter, refreshTick],
  );

  useEffect(() => {
    if (!productId) {
      return;
    }

    ledgerController.current?.abort();
    const controller = new AbortController();
    ledgerController.current = controller;

    void fetchInventoryMovements(
      {
        ...(reasonFilter ? { reason: reasonFilter } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
        page,
        limit: PAGE_LIMIT,
      },
      controller.signal,
    ).then(
      (data) => {
        if (controller.signal.aborted) return;
        setMovements(data.movements);
        setPagination(data.pagination);
        setLedgerError(null);
        setResolvedQueryKey(queryKey);
      },
      (failure) => {
        if (controller.signal.aborted) return;
        setLedgerError(describeInventoryError(failure).message);
        setResolvedQueryKey(queryKey);
      },
    );

    return () => {
      controller.abort();
    };
  }, [dateFrom, dateTo, page, productId, queryKey, reasonFilter]);

  const ledgerLoading = Boolean(productId) && resolvedQueryKey !== queryKey;

  const actualAverage = useMemo(() => {
    if (!product) return null;
    return formatActualAverage(
      product.availableWeightKg,
      product.availableFishCount,
    );
  }, [product]);

  function applyPreset(preset: 'all' | 'today' | '7d' | '30d') {
    setDateValidationError(null);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
      setDraftDateFrom('');
      setDraftDateTo('');
    } else {
      const range = getJakartaDateRangePreset(preset);
      setDateFrom(range.dateFrom);
      setDateTo(range.dateTo);
      setDraftDateFrom(range.dateFrom);
      setDraftDateTo(range.dateTo);
    }
    setPage(1);
    setDatePanelOpen(false);
  }

  function applyCustomDateRange() {
    if (draftDateFrom && draftDateTo && draftDateFrom > draftDateTo) {
      setDateValidationError(
        'Tanggal mulai tidak boleh melebihi tanggal akhir.',
      );
      return;
    }
    setDateValidationError(null);
    setDateFrom(draftDateFrom);
    setDateTo(draftDateTo);
    setPage(1);
    setDatePanelOpen(false);
  }

  if (productLoading && !product) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memuat data stok siap jual…
      </div>
    );
  }

  if (productError && !product) {
    return (
      <Alert variant="warning" className="items-center justify-between">
        <span>{productError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={() => {
            void reloadProduct();
          }}
        >
          Coba lagi
        </Button>
      </Alert>
    );
  }

  if (!product) {
    return null;
  }

  const isLowStock = product.availableWeightKg <= product.lowStockThresholdKg;
  const dateRangeLabel = formatDateRangeLabel(dateFrom, dateTo);
  const referenceAvgLabel = `Acuan produk: ~${product.avgFishPerKg.toLocaleString(
    'id-ID',
    {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    },
  )} ekor/kg`;

  return (
    <div className="grid gap-6">
      <div className="grid gap-5">
        <div className="grid gap-2">
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em] md:text-[28px]">
            Stok siap jual
          </h1>
          <p className="text-sm leading-[1.6] text-muted-foreground">
            Saldo berat dan jumlah ikan diperbarui dari setiap mutasi.
          </p>
        </div>

        {isLowStock && (
          <Alert variant="warning">
            <AlertTriangle
              className="mt-0.5 size-[18px] shrink-0"
              aria-hidden="true"
            />
            <span>
              Stok siap jual menipis ({formatKg(product.availableWeightKg)} kg
              dari batas minimal {formatKg(product.lowStockThresholdKg)} kg).
              Segera lakukan sortir panen dan tambah stok jual.
            </span>
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Berat Siap Jual
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {formatKg(product.availableWeightKg)} kg
            </span>
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Berat tersedia saat ini
            </span>
          </Card>

          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Jumlah Ikan Hidup
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {product.availableFishCount} ekor
            </span>
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Ikan di kolam penampungan
            </span>
          </Card>

          <Card className="gap-4 p-5 md:p-6">
            <span className="text-[13px] leading-[1.6] text-muted-foreground">
              Rata-rata Aktual
            </span>
            <span className="font-mono text-[26px] leading-[1.3] font-semibold tracking-[-0.04em] md:text-2xl">
              {actualAverage ? actualAverage.kgPerFish : '— kg/ekor'}
            </span>
            <span className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
              {actualAverage ? actualAverage.fishPerKg : referenceAvgLabel}
            </span>
          </Card>
        </div>
      </div>

      <div className="grid gap-5">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Button
            type="button"
            variant="default"
            onClick={() => openActionDialog('restock')}
          >
            <Plus aria-hidden="true" />
            Tambah Stok Jual
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isOutOfStock}
            onClick={() => openActionDialog('mortality')}
          >
            <Fish aria-hidden="true" />
            Catat Ikan Mati
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => openActionDialog('correction')}
          >
            <Scale aria-hidden="true" />
            Koreksi Stok
          </Button>
        </div>

        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Berat dan jumlah ikan tidak boleh kurang dari nol. Riwayat mutasi
            tersimpan permanen.
          </span>
        </Alert>
      </div>

      <section aria-labelledby="ledger-heading" className="grid gap-4">
        <h2
          id="ledger-heading"
          className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]"
        >
          Riwayat Mutasi Stok
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="relative">
            <label htmlFor="filter-reason" className="sr-only">
              Filter alasan mutasi
            </label>
            <select
              id="filter-reason"
              value={reasonFilter}
              onChange={(e) => {
                setReasonFilter(e.target.value as '' | InventoryReason);
                setPage(1);
              }}
              className="min-h-12 w-full cursor-pointer appearance-none rounded-[var(--radius-control)] border border-input bg-card pr-10 pl-4 text-sm font-medium text-foreground transition-colors outline-none hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {FILTER_REASON_OPTIONS.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute top-1/2 right-3.5 size-[18px] -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
          </div>

          <div ref={datePopoverRef} className="relative">
            <Button
              ref={dateTriggerRef}
              type="button"
              variant="outline"
              aria-expanded={datePanelOpen}
              aria-controls="date-range-popover"
              className="w-full justify-center"
              onClick={() => {
                setDraftDateFrom(dateFrom);
                setDraftDateTo(dateTo);
                setDateValidationError(null);
                setDatePanelOpen((open) => !open);
              }}
            >
              <CalendarDays aria-hidden="true" />
              <span>{dateRangeLabel}</span>
            </Button>

            {datePanelOpen && (
              <div
                id="date-range-popover"
                aria-label="Pilih rentang tanggal mutasi"
                className="absolute right-0 z-10 mt-2 grid w-full gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4 shadow-lg"
              >
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset('all')}
                  >
                    Semua Tanggal
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset('today')}
                  >
                    Hari Ini
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset('7d')}
                  >
                    7 Hari Terakhir
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset('30d')}
                  >
                    30 Hari Terakhir
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="filter-date-from">Dari Tanggal</Label>
                    <Input
                      id="filter-date-from"
                      type="date"
                      value={draftDateFrom}
                      onChange={(e) => {
                        setDraftDateFrom(e.target.value);
                        setDateValidationError(null);
                      }}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="filter-date-to">Sampai Tanggal</Label>
                    <Input
                      id="filter-date-to"
                      type="date"
                      value={draftDateTo}
                      onChange={(e) => {
                        setDraftDateTo(e.target.value);
                        setDateValidationError(null);
                      }}
                    />
                  </div>
                </div>

                {dateValidationError && (
                  <p className="text-[13px] text-destructive">
                    {dateValidationError}
                  </p>
                )}

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDatePanelOpen(false)}
                  >
                    Tutup
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={applyCustomDateRange}
                  >
                    Terapkan
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {ledgerLoading ? (
          <Card className="flex-row items-center gap-3 p-6 text-sm text-muted-foreground">
            <LoaderCircle
              className="size-5 animate-spin text-primary"
              aria-hidden="true"
            />
            Memuat riwayat mutasi stok…
          </Card>
        ) : ledgerError ? (
          <Alert variant="warning" className="items-center justify-between">
            <span>{ledgerError}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                setLedgerError(null);
                setRefreshTick((tick) => tick + 1);
              }}
            >
              Muat ulang
            </Button>
          </Alert>
        ) : movements.length === 0 ? (
          <Card className="items-center py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              Belum ada riwayat mutasi stok
            </p>
            <p className="text-[13px] text-muted-foreground">
              {reasonFilter || dateFrom || dateTo
                ? 'Tidak ada mutasi yang sesuai dengan filter yang dipilih.'
                : 'Klik Tambah Stok Jual untuk mulai mencatat stok siap jual.'}
            </p>
          </Card>
        ) : (
          <>
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="ledger-heading"
              className="hidden overflow-x-auto rounded-[var(--radius-card)] border border-border bg-card focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none lg:block"
            >
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-muted text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Waktu
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Jenis Mutasi
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Perubahan Berat
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Perubahan Ikan
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Saldo Akhir
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Referensi
                    </th>
                    <th scope="col" className="px-4 py-4 font-medium">
                      Admin
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-foreground">
                  {movements.map((movement) => {
                    const meta = REASON_META[movement.reason];
                    return (
                      <tr key={movement.id}>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatMovementTimestamp(movement.createdAt)}
                        </td>
                        <td className="px-4 py-5 whitespace-nowrap">
                          {meta.label}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatSignedKg(movement.deltaWeightKg)}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatSignedFish(movement.deltaFishCount)}
                        </td>
                        <td className="px-4 py-5 font-mono whitespace-nowrap">
                          {formatKg(movement.balanceWeightKg)} kg •{' '}
                          {movement.balanceFishCount} ekor
                        </td>
                        <td className="px-4 py-5 [overflow-wrap:anywhere]">
                          {movement.notes || '—'}
                        </td>
                        <td className="px-4 py-5 whitespace-nowrap">
                          {movement.createdByName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 lg:hidden">
              {movements.map((movement) => {
                const meta = REASON_META[movement.reason];
                return (
                  <div
                    key={movement.id}
                    className="grid gap-2 rounded-[var(--radius-control)] border border-border bg-card p-4"
                  >
                    <p className="text-sm font-medium [overflow-wrap:anywhere] text-foreground">
                      {meta.label}
                      {movement.notes ? ` • ${movement.notes}` : ''}
                    </p>
                    <p className="font-mono text-[13px] text-foreground">
                      {formatSignedKg(movement.deltaWeightKg)} •{' '}
                      {formatSignedFish(movement.deltaFishCount)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatMovementTimestamp(movement.createdAt)} • Saldo{' '}
                      {formatKg(movement.balanceWeightKg)} kg •{' '}
                      {movement.balanceFishCount} ekor •{' '}
                      {movement.createdByName}
                    </p>
                  </div>
                );
              })}
            </div>

            {pagination.totalPages > 1 && (
              <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="font-mono text-xs text-muted-foreground">
                  Halaman {pagination.page} dari {pagination.totalPages} (
                  {pagination.total} mutasi)
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft aria-hidden="true" />
                    Sebelumnya
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11 sm:min-h-9"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(pagination.totalPages, p + 1))
                    }
                  >
                    Berikutnya
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        <div
          className="flex flex-wrap gap-2"
          aria-label="Keterangan jenis mutasi"
        >
          {LEGEND_ORDER.map((reason) => {
            const meta = REASON_META[reason];
            return (
              <Badge key={reason} variant={meta.badgeVariant}>
                {meta.label}
              </Badge>
            );
          })}
        </div>
      </section>

      <InventoryDialog
        open={activeDialogMode !== null}
        mode={activeDialogMode}
        sessionKey={dialogSessionKey}
        product={product}
        onClose={closeActionDialog}
        onSuccess={handleMovementSuccess}
        onConflict={() => {
          void reloadProduct();
        }}
      />
    </div>
  );
}
