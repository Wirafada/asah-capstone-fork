import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  createHarvest,
  deleteHarvest,
  describeHarvestError,
  updateHarvest,
  type HarvestPayload,
  type HarvestRecord,
  type SaveHarvestResult,
} from '@/api/harvest';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  formatCalendarDate,
  formatDecimalInput,
  formatHarvestAverage,
  formatKg,
  getTodayJakartaYmd,
  hasMoreThanTwoDecimals,
  isValidYmd,
  normalizeDecimalDisplay,
  parseDecimalToHundredths,
  parsePositiveIntegerInput,
} from '@/lib/format';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;

function validateHarvestDateField(
  value: string,
  todayYmd: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Tanggal panen wajib diisi.';
  if (!isValidYmd(trimmed)) return 'Tanggal panen tidak valid.';
  if (trimmed > todayYmd) return 'Tanggal panen tidak boleh melebihi hari ini.';
  return null;
}

function validateFishCountField(raw: string): {
  fishCount: number;
  error: string | null;
} {
  const fishCount = parsePositiveIntegerInput(raw);
  if (!Number.isFinite(fishCount) || fishCount < 1) {
    return { fishCount, error: 'Jumlah ikan (ekor) minimal 1 ekor.' };
  }
  if (fishCount > MAX_FISH_COUNT) {
    return {
      fishCount,
      error: 'Jumlah ikan (ekor) melebihi batas maksimum.',
    };
  }
  return { fishCount, error: null };
}

function validateWeightField(rawNormalized: string): {
  weightKg: number;
  error: string | null;
} {
  if (hasMoreThanTwoDecimals(rawNormalized)) {
    return {
      weightKg: Number.NaN,
      error: 'Total berat (kg) maksimal 2 angka di belakang koma.',
    };
  }
  const weightHundredths = parseDecimalToHundredths(rawNormalized);
  const weightKg = weightHundredths / 100;
  if (!Number.isFinite(weightKg) || weightHundredths < 1) {
    return {
      weightKg: Number.NaN,
      error: 'Total berat (kg) minimal 0,01 kg.',
    };
  }
  if (weightHundredths > MAX_WEIGHT_HUNDREDTHS) {
    return {
      weightKg: Number.NaN,
      error: 'Total berat (kg) melebihi batas maksimum.',
    };
  }
  return { weightKg, error: null };
}

export function HarvestForm({
  initialHarvest,
  submitLabel,
  helperText,
  formHeadingId,
  formAriaLabel,
  autoFocusDate = false,
  dateInputRef: externalDateInputRef,
  onCancel,
  onSuccess,
  onSubmittingChange,
}: {
  initialHarvest?: HarvestRecord | undefined;
  submitLabel: string;
  helperText?: string;
  formHeadingId?: string;
  formAriaLabel?: string;
  autoFocusDate?: boolean;
  dateInputRef?: RefObject<HTMLInputElement | null>;
  onCancel?: (() => void) | undefined;
  onSuccess: (result: SaveHarvestResult) => void;
  onSubmittingChange?: ((submitting: boolean) => void) | undefined;
}) {
  const idPrefix = useId();
  const [todayYmd, setTodayYmd] = useState(() => getTodayJakartaYmd());
  const [harvestDate, setHarvestDate] = useState(
    initialHarvest?.harvestDate ?? todayYmd,
  );
  const [fishInput, setFishInput] = useState(
    initialHarvest ? String(initialHarvest.fishCount) : '',
  );
  const [weightInput, setWeightInput] = useState(
    initialHarvest ? formatDecimalInput(initialHarvest.weightKg) : '',
  );
  const [pondLocation, setPondLocation] = useState(
    initialHarvest?.pondLocation ?? '',
  );
  const [notes, setNotes] = useState(initialHarvest?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const dateDirtyRef = useRef(false);
  const editedFieldsRef = useRef<Set<string>>(new Set());
  const internalDateInputRef = useRef<HTMLInputElement>(null);
  const dateInputRef = externalDateInputRef ?? internalDateInputRef;
  const errorAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncToday = () => {
      const current = getTodayJakartaYmd();
      setTodayYmd((prev) => {
        if (prev !== current && !initialHarvest && !dateDirtyRef.current) {
          setHarvestDate(current);
        }
        return current;
      });
    };

    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', syncToday);
    return () => {
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', syncToday);
    };
  }, [initialHarvest]);

  useEffect(() => {
    if (formError) {
      errorAlertRef.current?.focus();
    }
  }, [formError, errorCount]);

  useEffect(() => {
    return () => {
      onSubmittingChange?.(false);
    };
  }, [onSubmittingChange]);

  function clearFieldError(field: string) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (formError) setFormError(null);
  }

  function setSingleFieldError(field: string, error: string | null) {
    setFieldErrors((prev) => {
      if (!error) {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      }
      return { ...prev, [field]: error };
    });
  }

  const liveAverage = useMemo(() => {
    const fishCount = parsePositiveIntegerInput(fishInput);
    const normalized = normalizeDecimalDisplay(weightInput);
    const weightHundredths = parseDecimalToHundredths(normalized);
    if (
      !Number.isFinite(fishCount) ||
      fishCount <= 0 ||
      !Number.isFinite(weightHundredths) ||
      weightHundredths <= 0
    ) {
      return null;
    }
    return formatHarvestAverage(fishCount, weightHundredths / 100);
  }, [fishInput, weightInput]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;

    const normalizedWeight = normalizeDecimalDisplay(weightInput);
    if (normalizedWeight !== weightInput) {
      setWeightInput(normalizedWeight);
    }

    const errors: Record<string, string> = {};
    const currentToday = getTodayJakartaYmd();
    setTodayYmd(currentToday);

    const dateError = validateHarvestDateField(harvestDate, currentToday);
    if (dateError) errors.harvestDate = dateError;

    const fishCheck = validateFishCountField(fishInput);
    if (fishCheck.error) errors.fishCount = fishCheck.error;

    const weightCheck = validateWeightField(normalizedWeight);
    if (weightCheck.error) errors.weightKg = weightCheck.error;

    const trimmedPond = pondLocation.trim();
    if (trimmedPond.length > 120) {
      errors.pondLocation = 'Lokasi kolam maksimal 120 karakter.';
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 1000) {
      errors.notes = 'Catatan panen maksimal 1000 karakter.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Periksa kembali data catatan panen yang Anda masukkan.');
      setErrorCount((c) => c + 1);
      return;
    }

    const payload: HarvestPayload = {
      harvestDate: harvestDate.trim(),
      fishCount: fishCheck.fishCount,
      weightKg: weightCheck.weightKg,
      pondLocation: trimmedPond,
      notes: trimmedNotes,
    };

    inFlight.current = true;
    setSubmitting(true);
    onSubmittingChange?.(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const result = initialHarvest
        ? await updateHarvest(initialHarvest.id, payload)
        : await createHarvest(payload);
      toast.success(result.message);
      if (!initialHarvest) {
        const freshToday = getTodayJakartaYmd();
        setTodayYmd(freshToday);
        setHarvestDate(freshToday);
        dateDirtyRef.current = false;
        editedFieldsRef.current.clear();
        setFishInput('');
        setWeightInput('');
        setPondLocation('');
        setNotes('');
      }
      onSuccess(result);
    } catch (failure) {
      const described = describeHarvestError(failure);
      setFormError(described.message);
      setErrorCount((c) => c + 1);
      setFieldErrors(described.fields);
      toast.error(described.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onSubmittingChange?.(false);
    }
  }

  return (
    <form
      noValidate
      aria-labelledby={formHeadingId}
      aria-label={!formHeadingId ? formAriaLabel : undefined}
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="grid gap-4"
      aria-busy={submitting}
    >
      {formError && (
        <Alert ref={errorAlertRef} tabIndex={-1} variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </Alert>
      )}

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-date`}>Tanggal Panen</Label>
        <Input
          ref={dateInputRef}
          id={`${idPrefix}-date`}
          name="harvestDate"
          type="date"
          required
          autoFocus={autoFocusDate}
          max={todayYmd}
          value={harvestDate}
          disabled={submitting}
          aria-invalid={!!fieldErrors.harvestDate}
          aria-describedby={
            fieldErrors.harvestDate ? `${idPrefix}-date-error` : undefined
          }
          onBlur={() => {
            if (editedFieldsRef.current.has('harvestDate')) {
              setSingleFieldError(
                'harvestDate',
                validateHarvestDateField(harvestDate, getTodayJakartaYmd()),
              );
            }
          }}
          onChange={(e) => {
            dateDirtyRef.current = true;
            editedFieldsRef.current.add('harvestDate');
            setHarvestDate(e.target.value);
            clearFieldError('harvestDate');
          }}
        />
        {fieldErrors.harvestDate && (
          <p
            id={`${idPrefix}-date-error`}
            className="text-[13px] text-destructive"
          >
            {fieldErrors.harvestDate}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-fish`}>Jumlah Ikan Dipanen</Label>
        <UnitInput
          id={`${idPrefix}-fish`}
          name="fishCount"
          type="text"
          inputMode="numeric"
          required
          placeholder="100"
          unit="ekor"
          value={fishInput}
          disabled={submitting}
          aria-invalid={!!fieldErrors.fishCount}
          aria-describedby={
            fieldErrors.fishCount ? `${idPrefix}-fish-error` : undefined
          }
          onBlur={() => {
            if (editedFieldsRef.current.has('fishCount')) {
              setSingleFieldError(
                'fishCount',
                validateFishCountField(fishInput).error,
              );
            }
          }}
          onChange={(e) => {
            editedFieldsRef.current.add('fishCount');
            setFishInput(e.target.value);
            clearFieldError('fishCount');
          }}
        />
        {fieldErrors.fishCount && (
          <p
            id={`${idPrefix}-fish-error`}
            className="text-[13px] text-destructive"
          >
            {fieldErrors.fishCount}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-weight`}>Total Berat Panen</Label>
        <UnitInput
          id={`${idPrefix}-weight`}
          name="weightKg"
          type="text"
          inputMode="decimal"
          required
          placeholder="36,50"
          unit="kg"
          value={weightInput}
          disabled={submitting}
          aria-invalid={!!fieldErrors.weightKg}
          aria-describedby={
            fieldErrors.weightKg ? `${idPrefix}-weight-error` : undefined
          }
          onBlur={() => {
            const normalized = normalizeDecimalDisplay(weightInput);
            setWeightInput(normalized);
            if (editedFieldsRef.current.has('weightKg')) {
              setSingleFieldError(
                'weightKg',
                validateWeightField(normalized).error,
              );
            }
          }}
          onChange={(e) => {
            editedFieldsRef.current.add('weightKg');
            setWeightInput(e.target.value);
            clearFieldError('weightKg');
          }}
        />
        <p className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
          {liveAverage ?? 'Rata-rata ukuran dihitung otomatis'}
        </p>
        {fieldErrors.weightKg && (
          <p
            id={`${idPrefix}-weight-error`}
            className="text-[13px] text-destructive"
          >
            {fieldErrors.weightKg}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-pond`}>
          Lokasi / Nama Kolam{' '}
          <span className="font-normal text-muted-foreground">(opsional)</span>
        </Label>
        <Input
          id={`${idPrefix}-pond`}
          name="pondLocation"
          type="text"
          maxLength={120}
          placeholder="Kolam A1"
          value={pondLocation}
          disabled={submitting}
          aria-invalid={!!fieldErrors.pondLocation}
          aria-describedby={
            fieldErrors.pondLocation ? `${idPrefix}-pond-error` : undefined
          }
          onChange={(e) => {
            setPondLocation(e.target.value);
            clearFieldError('pondLocation');
          }}
        />
        {fieldErrors.pondLocation && (
          <p
            id={`${idPrefix}-pond-error`}
            className="text-[13px] text-destructive"
          >
            {fieldErrors.pondLocation}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-notes`}>
          Catatan Panen / Sortir{' '}
          <span className="font-normal text-muted-foreground">(opsional)</span>
        </Label>
        <Textarea
          id={`${idPrefix}-notes`}
          name="notes"
          rows={3}
          maxLength={1000}
          placeholder="80 ekor siap jual, 20 ekor kecil dikembalikan ke kolam pembesaran."
          value={notes}
          disabled={submitting}
          aria-invalid={!!fieldErrors.notes}
          aria-describedby={
            fieldErrors.notes ? `${idPrefix}-notes-error` : undefined
          }
          onChange={(e) => {
            setNotes(e.target.value);
            clearFieldError('notes');
          }}
        />
        {fieldErrors.notes && (
          <p
            id={`${idPrefix}-notes-error`}
            className="text-[13px] text-destructive"
          >
            {fieldErrors.notes}
          </p>
        )}
      </div>

      <div
        className={
          onCancel
            ? 'flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end'
            : 'grid gap-2'
        }
      >
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onCancel}
          >
            Batal
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting && (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          )}
          {submitting ? 'Menyimpan…' : submitLabel}
        </Button>
      </div>

      {helperText && (
        <p className="text-[13px] leading-[1.6] text-muted-foreground">
          {helperText}
        </p>
      )}
    </form>
  );
}

export function EditHarvestDialog({
  harvest,
  onClose,
  onSuccess,
}: {
  harvest: HarvestRecord | null;
  onClose: () => void;
  onSuccess: (result: SaveHarvestResult) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <ActionSheet
      open={harvest !== null}
      onClose={onClose}
      dismissible={!submitting}
      title="Edit Catatan Panen"
      description="Perbaiki catatan operasional panen tanpa mengubah stok siap jual."
    >
      {harvest && (
        <HarvestForm
          key={`${harvest.id}-${harvest.updatedAt}`}
          initialHarvest={harvest}
          formAriaLabel="Edit Catatan Panen"
          autoFocusDate
          submitLabel="Simpan Perubahan"
          onCancel={onClose}
          onSuccess={onSuccess}
          onSubmittingChange={setSubmitting}
        />
      )}
    </ActionSheet>
  );
}

function DeleteHarvestContent({
  harvest,
  onClose,
  onDeleted,
  onSubmittingChange,
}: {
  harvest: HarvestRecord;
  onClose: () => void;
  onDeleted: (deletedId: string) => void;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    return () => {
      onSubmittingChange(false);
    };
  }, [onSubmittingChange]);

  async function handleConfirmDelete() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    onSubmittingChange(true);
    setErrorMessage(null);
    try {
      const result = await deleteHarvest(harvest.id);
      toast.success(result.message);
      onDeleted(result.deletedId);
    } catch (failure) {
      const described = describeHarvestError(failure);
      setErrorMessage(described.message);
      toast.error(described.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  return (
    <div className="grid gap-4">
      {errorMessage && (
        <Alert variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </Alert>
      )}

      <div className="grid gap-1 rounded-[var(--radius-control)] border border-border bg-muted px-4 py-3 text-[13px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Tanggal panen:</span>
          <span className="font-mono font-medium text-foreground">
            {formatCalendarDate(harvest.harvestDate)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Lokasi kolam:</span>
          <span className="font-medium text-foreground">
            {harvest.pondLocation || '—'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">Hasil panen:</span>
          <span className="font-mono font-semibold text-foreground">
            {harvest.fishCount} ekor • {formatKg(harvest.weightKg)} kg
          </span>
        </div>
      </div>

      <p className="text-[13px] leading-[1.6] text-muted-foreground">
        Menghapus catatan panen tidak mengubah stok siap jual atau riwayat
        mutasi stok.
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          className="border-destructive bg-kematian-bg text-kematian-text hover:bg-kematian-bg/80 hover:text-kematian-text"
          onClick={() => {
            void handleConfirmDelete();
          }}
        >
          {submitting && (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          )}
          {submitting ? 'Menghapus…' : 'Hapus Catatan'}
        </Button>
      </div>
    </div>
  );
}

export function DeleteHarvestDialog({
  harvest,
  onClose,
  onDeleted,
}: {
  harvest: HarvestRecord | null;
  onClose: () => void;
  onDeleted: (deletedId: string) => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  return (
    <ActionSheet
      open={harvest !== null}
      onClose={onClose}
      dismissible={!submitting}
      title="Hapus Catatan Panen?"
      description="Tindakan ini menghapus catatan panen secara permanen."
    >
      {harvest && (
        <DeleteHarvestContent
          key={harvest.id}
          harvest={harvest}
          onClose={onClose}
          onDeleted={onDeleted}
          onSubmittingChange={setSubmitting}
        />
      )}
    </ActionSheet>
  );
}
