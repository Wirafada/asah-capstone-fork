import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getJakartaDateRangePreset } from '@/lib/format';

export type DateRangePresetKey = 'month' | 'all' | 'today' | '7d' | '30d';

export interface DateRangePresetOption {
  key: DateRangePresetKey;
  label: string;
}

const DEFAULT_PRESETS: DateRangePresetOption[] = [
  { key: 'all', label: 'Semua Tanggal' },
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari Terakhir' },
  { key: '30d', label: '30 Hari Terakhir' },
];

function hasNativeOrPolyfilledPopover(): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    Object.hasOwn(HTMLElement.prototype, 'popover') &&
    typeof HTMLElement.prototype.showPopover === 'function'
  );
}

function isPolyfilledPopover(): boolean {
  return (
    hasNativeOrPolyfilledPopover() &&
    !/native code/i.test(HTMLElement.prototype.showPopover.toString())
  );
}

export function DateRangePopover({
  id,
  triggerLabel,
  ariaLabel,
  dateFrom,
  dateTo,
  activePresetKey,
  presets = DEFAULT_PRESETS,
  maxDate,
  triggerClassName = 'w-full justify-center',
  onApplyPreset,
  onApplyCustomRange,
}: {
  id?: string;
  triggerLabel: string;
  ariaLabel: string;
  dateFrom: string;
  dateTo: string;
  activePresetKey?: string;
  presets?: DateRangePresetOption[];
  maxDate?: string;
  triggerClassName?: string;
  onApplyPreset: (
    preset: DateRangePresetKey,
    range: { dateFrom: string; dateTo: string },
  ) => void;
  onApplyCustomRange: (range: { dateFrom: string; dateTo: string }) => void;
}) {
  const generatedId = useId();
  const popoverId = id ?? `${generatedId}-popover`;
  const fromInputId = `${generatedId}-from`;
  const toInputId = `${generatedId}-to`;

  const [popoverReady, setPopoverReady] = useState(
    hasNativeOrPolyfilledPopover,
  );
  const [open, setOpen] = useState(false);
  const [draftDateFrom, setDraftDateFrom] = useState(dateFrom);
  const [draftDateTo, setDraftDateTo] = useState(dateTo);
  const [validationError, setValidationError] = useState<string | null>(null);

  const openRef = useRef(open);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    if (hasNativeOrPolyfilledPopover()) {
      return;
    }
    let cancelled = false;
    void import('@oddbird/popover-polyfill').then(() => {
      if (cancelled) return;
      const ready = hasNativeOrPolyfilledPopover();
      setPopoverReady(ready);
      if (ready && openRef.current && popoverRef.current) {
        try {
          popoverRef.current.showPopover();
        } catch {
          // Ignore if already open or detached.
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const resetDraftFromCommitted = useCallback(() => {
    setDraftDateFrom(dateFrom);
    setDraftDateTo(dateTo);
    setValidationError(null);
  }, [dateFrom, dateTo]);

  useEffect(() => {
    const popoverEl = popoverRef.current;
    if (!popoverEl) return;

    const onToggle = (event: Event) => {
      const nextOpen =
        (event as Event & { newState?: string }).newState === 'open';
      if (nextOpen) {
        resetDraftFromCommitted();
      }
      setOpen(nextOpen);
    };

    popoverEl.addEventListener('toggle', onToggle);
    return () => {
      popoverEl.removeEventListener('toggle', onToggle);
    };
  }, [resetDraftFromCommitted]);

  useEffect(() => {
    if (!open || popoverReady) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, popoverReady]);

  function closePopover(restoreFocus: boolean) {
    const popoverEl = popoverRef.current;
    if (popoverEl && typeof popoverEl.hidePopover === 'function') {
      try {
        popoverEl.hidePopover();
      } catch {
        // Popover may already be closed.
      }
    }
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function handleTriggerClick() {
    if (popoverReady) {
      return;
    }
    if (!open) {
      resetDraftFromCommitted();
    }
    setOpen((prev) => !prev);
  }

  function handlePresetClick(preset: DateRangePresetKey) {
    setValidationError(null);
    const range =
      preset === 'all'
        ? { dateFrom: '', dateTo: '' }
        : getJakartaDateRangePreset(preset);
    setDraftDateFrom(range.dateFrom);
    setDraftDateTo(range.dateTo);
    onApplyPreset(preset, range);
    closePopover(true);
  }

  function handleApplyCustom() {
    if (draftDateFrom && draftDateTo && draftDateFrom > draftDateTo) {
      setValidationError('Tanggal mulai tidak boleh melebihi tanggal akhir.');
      return;
    }
    if (
      maxDate &&
      ((draftDateFrom && draftDateFrom > maxDate) ||
        (draftDateTo && draftDateTo > maxDate))
    ) {
      setValidationError('Tanggal filter tidak boleh melebihi hari ini.');
      return;
    }
    setValidationError(null);
    onApplyCustomRange({ dateFrom: draftDateFrom, dateTo: draftDateTo });
    closePopover(true);
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        popoverTarget={popoverId}
        aria-expanded={open}
        aria-controls={popoverId}
        className={triggerClassName}
        onClick={handleTriggerClick}
      >
        <CalendarDays aria-hidden="true" />
        <span>{triggerLabel}</span>
      </Button>

      <div
        ref={popoverRef}
        id={popoverId}
        aria-label={ariaLabel}
        hidden={!popoverReady && !open ? true : undefined}
        data-fallback-open={!popoverReady && open ? 'true' : undefined}
        style={open && isPolyfilledPopover() ? { display: 'grid' } : undefined}
        {...({ popover: 'auto' } as Record<string, string>)}
        className="anchored-popover z-20 w-full min-w-[280px] gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-lg sm:w-[340px]"
      >
        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => (
            <Button
              key={preset.key}
              type="button"
              variant={activePresetKey === preset.key ? 'default' : 'outline'}
              size="sm"
              onClick={() => handlePresetClick(preset.key)}
            >
              {preset.label}
            </Button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={fromInputId}>Dari Tanggal</Label>
            <Input
              id={fromInputId}
              type="date"
              max={maxDate}
              value={draftDateFrom}
              onChange={(e) => {
                setDraftDateFrom(e.target.value);
                setValidationError(null);
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={toInputId}>Sampai Tanggal</Label>
            <Input
              id={toInputId}
              type="date"
              max={maxDate}
              value={draftDateTo}
              onChange={(e) => {
                setDraftDateTo(e.target.value);
                setValidationError(null);
              }}
            />
          </div>
        </div>

        {validationError && (
          <p className="text-[13px] text-destructive">{validationError}</p>
        )}

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => closePopover(true)}
          >
            Tutup
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleApplyCustom}
          >
            Terapkan
          </Button>
        </div>
      </div>
    </div>
  );
}
