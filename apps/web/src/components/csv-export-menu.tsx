import { useId } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { type ExportDataset } from '@/api/exports';
import { Button } from '@/components/ui/button';
import { useCsvExport } from '@/hooks/use-csv-export';
import { usePopover } from '@/hooks/use-popover';

const EXPORT_ITEMS: { dataset: ExportDataset; label: string }[] = [
  { dataset: 'transactions', label: 'Transaksi.csv' },
  { dataset: 'harvests', label: 'Panen.csv' },
  { dataset: 'inventory-movements', label: 'Mutasi-Stok.csv' },
];

export function CsvExportMenu({
  tanggal_mulai,
  tanggal_akhir,
  id,
  align = 'end',
}: {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  id?: string;
  align?: 'start' | 'end';
}) {
  const generatedId = useId();
  const popoverId = id ?? `${generatedId}-csv-popover`;
  const { downloading, exportCsv } = useCsvExport();
  const {
    popoverReady,
    open,
    containerRef,
    triggerRef,
    popoverRef,
    closePopover,
    handleTriggerClick,
    polyfilledOpenStyle,
  } = usePopover();

  async function handleDownload(dataset: ExportDataset) {
    const ok = await exportCsv(dataset, {
      ...(tanggal_mulai ? { tanggal_mulai } : {}),
      ...(tanggal_akhir ? { tanggal_akhir } : {}),
    });
    if (ok) {
      closePopover(true);
    }
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        popoverTarget={popoverId}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={handleTriggerClick}
      >
        <Download aria-hidden="true" />
        <span>Unduh CSV</span>
      </Button>

      <div
        ref={popoverRef}
        id={popoverId}
        aria-label="Pilih laporan CSV"
        hidden={!popoverReady && !open ? true : undefined}
        data-fallback-open={!popoverReady && open ? 'true' : undefined}
        data-align={align}
        style={polyfilledOpenStyle}
        {...({ popover: 'auto' } as Record<string, string>)}
        className="anchored-popover z-30 w-64 gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-lg"
      >
        <p className="text-sm font-semibold text-foreground">Unduh CSV</p>
        <div className="grid gap-2">
          {EXPORT_ITEMS.map((item) => {
            const isBusy = downloading === item.dataset;
            return (
              <Button
                key={item.dataset}
                type="button"
                variant="outline"
                disabled={downloading !== null}
                className="w-full justify-start"
                onClick={() => {
                  void handleDownload(item.dataset);
                }}
              >
                {isBusy ? (
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Download className="size-4" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </Button>
            );
          })}
        </div>
        <p className="text-[13px] leading-[1.6] text-muted-foreground">
          Laporan mengikuti filter periode yang dipilih.
        </p>
      </div>
    </div>
  );
}
