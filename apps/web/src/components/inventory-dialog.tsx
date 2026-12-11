import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Calculator, CircleAlert, Info, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  describeInventoryError,
  recordInventoryMovement,
  type ManualMovementReason,
  type RecordMovementPayload,
  type RecordMovementResult,
} from '@/api/inventory';
import type { AdminProduct } from '@/api/product';
import { ActionSheet } from '@/components/ui/action-sheet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  formatDecimalInput,
  formatKg,
  formatSignedFish,
  formatSignedKg,
  hasMoreThanTwoDecimals,
  normalizeDecimalDisplay,
  numberToHundredths,
  parseDecimalToHundredths,
} from '@/lib/format';

type CorrectionInputMode = 'target' | 'delta';

const DIALOG_COPY: Record<
  ManualMovementReason,
  {
    title: string;
    description: string;
    submitLabel: string;
    notesPlaceholder: string;
  }
> = {
  masuk: {
    title: 'Tambah Stok Jual',
    description:
      'Masukkan ikan hasil sortir yang siap dijual ke stok penampungan.',
    submitLabel: 'Simpan Tambah Stok',
    notesPlaceholder: 'Contoh: Hasil sortir panen Kolam Budidaya 1',
  },
  kematian: {
    title: 'Catat Ikan Mati',
    description:
      'Catat pengurangan stok akibat ikan mati di kolam penampungan.',
    submitLabel: 'Simpan Catatan Kematian',
    notesPlaceholder: 'Contoh: Ikan mati di kolam penjualan',
  },
  koreksi: {
    title: 'Koreksi Stok',
    description:
      'Sesuaikan berat atau jumlah ikan dengan kondisi aktual timbangan.',
    submitLabel: 'Simpan Koreksi Stok',
    notesPlaceholder: 'Contoh: Hitung ulang saat bersih kolam',
  },
};

function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseSignedIntegerInput(raw: string): number {
  const trimmed = raw.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) return Number.NaN;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

export interface HarvestRestockContext {
  weightKg: number;
  fishCount: number;
}

function InventoryDialogForm({
  mode,
  product,
  initialNotes,
  initialReferenceId,
  harvestContext,
  onClose,
  onSuccess,
  onConflict,
  onSubmittingChange,
}: {
  mode: ManualMovementReason;
  product: AdminProduct;
  initialNotes?: string | undefined;
  initialReferenceId?: string | undefined;
  harvestContext?: HarvestRestockContext | null | undefined;
  onClose: () => void;
  onSuccess: (result: RecordMovementResult) => void;
  onConflict?: (() => void) | undefined;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const [weightInput, setWeightInput] = useState(
    mode === 'koreksi' ? formatDecimalInput(product.saldo_kg) : '',
  );
  const [fishInput, setFishInput] = useState(
    mode === 'koreksi' ? String(product.saldo_ekor) : '',
  );
  const [correctionMode, setCorrectionMode] =
    useState<CorrectionInputMode>('target');
  const [referenceId, setReferenceId] = useState(
    mode === 'masuk' ? (initialReferenceId ?? '').slice(0, 64) : '',
  );
  const [notes, setNotes] = useState(
    mode === 'masuk' ? (initialNotes ?? '').slice(0, 500) : '',
  );
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const errorAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (formError) {
      errorAlertRef.current?.focus();
    }
  }, [formError, errorCount]);

  useEffect(() => {
    return () => {
      onSubmittingChange(false);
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

  function handleCorrectionModeChange(nextMode: CorrectionInputMode) {
    if (nextMode === correctionMode) return;
    setCorrectionMode(nextMode);
    setFieldErrors({});
    setFormError(null);
    if (nextMode === 'target') {
      setWeightInput(formatDecimalInput(product.saldo_kg));
      setFishInput(String(product.saldo_ekor));
    } else {
      setWeightInput('0');
      setFishInput('0');
    }
  }

  function handleEstimateMortalityWeight() {
    const fishCount = parseSignedIntegerInput(fishInput);
    if (!Number.isFinite(fishCount) || fishCount <= 0) {
      setFieldErrors((prev) => ({
        ...prev,
        jumlah_ekor:
          'Isi jumlah ikan mati terlebih dahulu untuk estimasi berat.',
      }));
      return;
    }
    const estimatedKg = Math.max(
      0.01,
      roundTwoDecimals(fishCount / product.rata_ikan_per_kg),
    );
    setWeightInput(formatDecimalInput(estimatedKg));
    clearFieldError('berat_kg');
  }

  const preview = useMemo(() => {
    const weightHundredths = parseDecimalToHundredths(
      normalizeDecimalDisplay(weightInput),
    );
    const parsedFish = parseSignedIntegerInput(fishInput);
    const hasWeight = Number.isFinite(weightHundredths);
    const hasFish = Number.isFinite(parsedFish);
    const currentWeightHundredths = numberToHundredths(product.saldo_kg);

    if (mode === 'masuk') {
      if (!hasWeight || !hasFish || weightHundredths <= 0 || parsedFish <= 0) {
        return null;
      }
      const nextWeight = (currentWeightHundredths + weightHundredths) / 100;
      const nextFish = product.saldo_ekor + parsedFish;
      return {
        deltaWeightKg: weightHundredths / 100,
        deltaFishCount: parsedFish,
        nextWeightKg: nextWeight,
        nextFishCount: nextFish,
        negative: false,
      };
    }

    if (mode === 'kematian') {
      if (!hasWeight || !hasFish || weightHundredths <= 0 || parsedFish <= 0) {
        return null;
      }
      const nextWeight = (currentWeightHundredths - weightHundredths) / 100;
      const nextFish = product.saldo_ekor - parsedFish;
      return {
        deltaWeightKg: -(weightHundredths / 100),
        deltaFishCount: -parsedFish,
        nextWeightKg: nextWeight,
        nextFishCount: nextFish,
        negative: nextWeight < 0 || nextFish < 0,
      };
    }

    if (!hasWeight || !hasFish) return null;
    if (correctionMode === 'target') {
      if (weightHundredths < 0 || parsedFish < 0) return null;
      const deltaWeightHundredths = weightHundredths - currentWeightHundredths;
      const deltaFish = parsedFish - product.saldo_ekor;
      return {
        deltaWeightKg: deltaWeightHundredths / 100,
        deltaFishCount: deltaFish,
        nextWeightKg: weightHundredths / 100,
        nextFishCount: parsedFish,
        negative: false,
      };
    }

    const nextWeight = (currentWeightHundredths + weightHundredths) / 100;
    const nextFish = product.saldo_ekor + parsedFish;
    return {
      deltaWeightKg: weightHundredths / 100,
      deltaFishCount: parsedFish,
      nextWeightKg: nextWeight,
      nextFishCount: nextFish,
      negative: nextWeight < 0 || nextFish < 0,
    };
  }, [correctionMode, fishInput, mode, product, weightInput]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;

    const normalizedWeightInput = normalizeDecimalDisplay(weightInput);
    if (normalizedWeightInput !== weightInput) {
      setWeightInput(normalizedWeightInput);
    }

    const errors: Record<string, string> = {};
    const trimmedNotes = notes.trim();
    const trimmedReference = referenceId.trim();
    if (mode === 'koreksi' && !trimmedNotes) {
      errors.keterangan = 'Catatan koreksi wajib diisi.';
    } else if (trimmedNotes.length > 500) {
      errors.keterangan = 'Catatan maksimal 500 karakter.';
    }
    if (mode === 'masuk' && trimmedReference.length > 64) {
      errors.id_referensi = 'ID referensi maksimal 64 karakter.';
    }

    let payload: RecordMovementPayload | null = null;

    if (mode === 'masuk' || mode === 'kematian') {
      const fishCount = parseSignedIntegerInput(fishInput);
      let weightKg = Number.NaN;
      if (hasMoreThanTwoDecimals(normalizedWeightInput)) {
        errors.berat_kg = 'Berat (kg) maksimal 2 angka di belakang koma.';
      } else {
        const weightHundredths = parseDecimalToHundredths(
          normalizedWeightInput,
        );
        weightKg = weightHundredths / 100;
        if (!Number.isFinite(weightKg) || weightHundredths < 1) {
          errors.berat_kg = 'Berat (kg) minimal 0,01 kg.';
        } else if (weightHundredths > 9_999_999_999) {
          errors.berat_kg = 'Berat (kg) melebihi batas maksimum.';
        }
      }

      if (!Number.isFinite(fishCount) || fishCount < 1) {
        errors.jumlah_ekor = 'Jumlah ikan (ekor) minimal 1 ekor.';
      } else if (fishCount > 2147483647) {
        errors.jumlah_ekor = 'Jumlah ikan (ekor) melebihi batas maksimum.';
      }

      if (Object.keys(errors).length === 0) {
        payload =
          mode === 'masuk'
            ? {
                jenis: 'masuk',
                berat_kg: weightKg,
                jumlah_ekor: fishCount,
                id_referensi: trimmedReference || null,
                keterangan: trimmedNotes,
              }
            : {
                jenis: 'kematian',
                berat_kg: weightKg,
                jumlah_ekor: fishCount,
                keterangan: trimmedNotes,
              };
      }
    } else if (correctionMode === 'target') {
      const targetFish = parseSignedIntegerInput(fishInput);
      let targetWeightHundredths = Number.NaN;
      if (hasMoreThanTwoDecimals(normalizedWeightInput)) {
        errors.perubahan_kg = 'Berat aktual maksimal 2 angka di belakang koma.';
      } else {
        targetWeightHundredths = parseDecimalToHundredths(
          normalizedWeightInput,
        );
        const targetWeight = targetWeightHundredths / 100;
        if (!Number.isFinite(targetWeight) || targetWeightHundredths < 0) {
          errors.perubahan_kg = 'Berat aktual tidak boleh kurang dari 0 kg.';
        } else if (targetWeightHundredths > 9_999_999_999) {
          errors.perubahan_kg = 'Berat aktual melebihi batas maksimum.';
        }
      }

      if (!Number.isFinite(targetFish) || targetFish < 0) {
        errors.perubahan_ekor = 'Jumlah ikan aktual tidak boleh kurang dari 0.';
      } else if (targetFish > 2147483647) {
        errors.perubahan_ekor = 'Jumlah ikan aktual melebihi batas maksimum.';
      }

      if (Object.keys(errors).length === 0) {
        const deltaWeightKg =
          (targetWeightHundredths - numberToHundredths(product.saldo_kg)) / 100;
        const deltaFishCount = targetFish - product.saldo_ekor;
        if (deltaWeightKg === 0 && deltaFishCount === 0) {
          errors.form =
            'Nilai aktual sama dengan stok saat ini. Ubah salah satu nilai.';
        } else {
          payload = {
            jenis: 'koreksi',
            perubahan_kg: deltaWeightKg,
            perubahan_ekor: deltaFishCount,
            keterangan: trimmedNotes,
          };
        }
      }
    } else {
      const deltaFishCount = parseSignedIntegerInput(fishInput);
      let deltaWeightHundredths = Number.NaN;
      let deltaWeightKg = Number.NaN;
      if (hasMoreThanTwoDecimals(normalizedWeightInput)) {
        errors.perubahan_kg =
          'Perubahan berat maksimal 2 angka di belakang koma.';
      } else {
        deltaWeightHundredths = parseDecimalToHundredths(normalizedWeightInput);
        deltaWeightKg = deltaWeightHundredths / 100;
        if (!Number.isFinite(deltaWeightKg)) {
          errors.perubahan_kg =
            'Masukkan perubahan berat yang valid (contoh: -0,30 atau 1,50).';
        } else if (Math.abs(deltaWeightHundredths) > 9_999_999_999) {
          errors.perubahan_kg = 'Perubahan berat melebihi batas maksimum.';
        }
      }

      if (!Number.isFinite(deltaFishCount)) {
        errors.perubahan_ekor =
          'Masukkan perubahan jumlah ikan bulat (contoh: 0, -2, atau 5).';
      } else if (Math.abs(deltaFishCount) > 2147483647) {
        errors.perubahan_ekor =
          'Perubahan jumlah ikan melebihi batas maksimum.';
      }

      if (Object.keys(errors).length === 0) {
        if (deltaWeightHundredths === 0 && deltaFishCount === 0) {
          errors.form =
            'Perubahan berat atau jumlah ikan tidak boleh keduanya 0.';
        } else {
          payload = {
            jenis: 'koreksi',
            perubahan_kg: deltaWeightKg,
            perubahan_ekor: deltaFishCount,
            keterangan: trimmedNotes,
          };
        }
      }
    }

    if (Object.keys(errors).length > 0 || !payload) {
      const summary =
        errors.form ?? 'Periksa kembali data mutasi stok yang Anda masukkan.';
      delete errors.form;
      setFieldErrors(errors);
      setFormError(summary);
      setErrorCount((c) => c + 1);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    onSubmittingChange(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const result = await recordInventoryMovement(payload);
      toast.success(result.message);
      onSuccess(result);
    } catch (failure) {
      const described = describeInventoryError(failure);
      if (described.code === 'INSUFFICIENT_INVENTORY') {
        onConflict?.();
      }
      setFormError(described.message);
      setErrorCount((c) => c + 1);
      setFieldErrors(described.fields);
      toast.error(described.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
      onSubmittingChange(false);
    }
  }

  const copy = DIALOG_COPY[mode];
  const weightErrorKey = mode === 'koreksi' ? 'perubahan_kg' : 'berat_kg';
  const fishErrorKey = mode === 'koreksi' ? 'perubahan_ekor' : 'jumlah_ekor';
  const weightError = fieldErrors[weightErrorKey];
  const fishError = fieldErrors[fishErrorKey];

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="grid gap-4"
      aria-busy={submitting}
    >
      <div className="rounded-[var(--radius-control)] border border-border bg-muted px-4 py-3 text-[13px]">
        <span className="text-muted-foreground">Stok saat ini: </span>
        <span className="font-mono font-medium text-foreground">
          {formatKg(product.saldo_kg)} kg • {product.saldo_ekor} ekor
        </span>
      </div>

      {mode === 'koreksi' && (
        <div
          role="group"
          aria-label="Mode koreksi stok"
          className="grid grid-cols-2 gap-2 rounded-[var(--radius-control)] bg-muted p-1"
        >
          <button
            type="button"
            aria-pressed={correctionMode === 'target'}
            disabled={submitting}
            onClick={() => handleCorrectionModeChange('target')}
            className={`min-h-10 cursor-pointer rounded-[var(--radius-control)] px-3 text-xs font-medium transition-colors ${
              correctionMode === 'target'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Target Stok Aktual
          </button>
          <button
            type="button"
            aria-pressed={correctionMode === 'delta'}
            disabled={submitting}
            onClick={() => handleCorrectionModeChange('delta')}
            className={`min-h-10 cursor-pointer rounded-[var(--radius-control)] px-3 text-xs font-medium transition-colors ${
              correctionMode === 'delta'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Penyesuaian (+/-)
          </button>
        </div>
      )}

      {formError && (
        <Alert ref={errorAlertRef} tabIndex={-1} variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </Alert>
      )}

      {mode === 'kematian' ? (
        <>
          <div className="grid gap-2">
            <Label htmlFor="inventory-fish">Jumlah Ikan Mati</Label>
            <UnitInput
              id="inventory-fish"
              name="jumlah_ekor"
              type="text"
              inputMode="numeric"
              autoFocus
              placeholder="2"
              unit="ekor"
              value={fishInput}
              disabled={submitting}
              aria-invalid={!!fishError}
              aria-describedby={fishError ? 'inventory-fish-error' : undefined}
              onChange={(e) => {
                setFishInput(e.target.value);
                clearFieldError(fishErrorKey);
              }}
            />
            {fishError && (
              <p
                id="inventory-fish-error"
                className="text-[13px] text-destructive"
              >
                {fishError}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="inventory-weight">Berat Ikan Mati</Label>
            <UnitInput
              id="inventory-weight"
              name="berat_kg"
              type="text"
              inputMode="decimal"
              placeholder="0,50"
              unit="kg"
              value={weightInput}
              disabled={submitting}
              aria-invalid={!!weightError}
              aria-describedby={
                weightError ? 'inventory-weight-error' : undefined
              }
              onBlur={() =>
                setWeightInput((value) => normalizeDecimalDisplay(value))
              }
              onChange={(e) => {
                setWeightInput(e.target.value);
                clearFieldError(weightErrorKey);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10 w-fit"
              disabled={submitting}
              onClick={handleEstimateMortalityWeight}
            >
              <Calculator aria-hidden="true" />
              Estimasi dari acuan (~
              {product.rata_ikan_per_kg.toLocaleString('id-ID', {
                minimumFractionDigits: 1,
                maximumFractionDigits: 2,
              })}{' '}
              ekor/kg)
            </Button>
            {weightError && (
              <p
                id="inventory-weight-error"
                className="text-[13px] text-destructive"
              >
                {weightError}
              </p>
            )}
          </div>
        </>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="inventory-weight">
              {mode === 'masuk'
                ? 'Berat Masuk'
                : correctionMode === 'target'
                  ? 'Berat Aktual Timbangan'
                  : 'Perubahan Berat (+/-)'}
            </Label>
            <UnitInput
              id="inventory-weight"
              name={weightErrorKey}
              type="text"
              inputMode={
                mode === 'koreksi' && correctionMode === 'delta'
                  ? 'text'
                  : 'decimal'
              }
              autoFocus
              placeholder={
                mode === 'masuk'
                  ? '30,00'
                  : correctionMode === 'target'
                    ? '26,90'
                    : '-0,30'
              }
              unit="kg"
              value={weightInput}
              disabled={submitting}
              aria-invalid={!!weightError}
              aria-describedby={
                weightError ? 'inventory-weight-error' : undefined
              }
              onBlur={() =>
                setWeightInput((value) => normalizeDecimalDisplay(value))
              }
              onChange={(e) => {
                setWeightInput(e.target.value);
                clearFieldError(weightErrorKey);
              }}
            />
            {weightError && (
              <p
                id="inventory-weight-error"
                className="text-[13px] text-destructive"
              >
                {weightError}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="inventory-fish">
              {mode === 'masuk'
                ? 'Jumlah Ikan'
                : correctionMode === 'target'
                  ? 'Jumlah Ikan Aktual'
                  : 'Perubahan Ikan (+/-)'}
            </Label>
            <UnitInput
              id="inventory-fish"
              name={fishErrorKey}
              type="text"
              inputMode={mode === 'koreksi' ? 'text' : 'numeric'}
              placeholder={
                mode === 'masuk'
                  ? '80'
                  : correctionMode === 'target'
                    ? '73'
                    : '0'
              }
              unit="ekor"
              value={fishInput}
              disabled={submitting}
              aria-invalid={!!fishError}
              aria-describedby={fishError ? 'inventory-fish-error' : undefined}
              onChange={(e) => {
                setFishInput(e.target.value);
                clearFieldError(fishErrorKey);
              }}
            />
            {fishError && (
              <p
                id="inventory-fish-error"
                className="text-[13px] text-destructive"
              >
                {fishError}
              </p>
            )}
          </div>
        </div>
      )}

      {mode === 'masuk' && (
        <div className="grid gap-2">
          <Label htmlFor="inventory-reference-id">
            ID Referensi{' '}
            <span className="font-normal text-muted-foreground">
              (opsional)
            </span>
          </Label>
          <Input
            id="inventory-reference-id"
            name="id_referensi"
            maxLength={64}
            placeholder="Contoh: PN001"
            className="font-mono"
            value={referenceId}
            disabled={submitting}
            aria-invalid={!!fieldErrors.id_referensi}
            aria-describedby={
              fieldErrors.id_referensi
                ? 'inventory-reference-id-error'
                : undefined
            }
            onChange={(e) => {
              setReferenceId(e.target.value);
              clearFieldError('id_referensi');
            }}
          />
          {fieldErrors.id_referensi && (
            <p
              id="inventory-reference-id-error"
              className="text-[13px] text-destructive"
            >
              {fieldErrors.id_referensi}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="inventory-notes">
          {mode === 'koreksi' ? (
            'Keterangan / Alasan Koreksi'
          ) : (
            <>
              Keterangan{' '}
              <span className="font-normal text-muted-foreground">
                (opsional)
              </span>
            </>
          )}
        </Label>
        <Input
          id="inventory-notes"
          name="keterangan"
          maxLength={500}
          required={mode === 'koreksi'}
          placeholder={copy.notesPlaceholder}
          value={notes}
          disabled={submitting}
          aria-invalid={!!fieldErrors.keterangan}
          aria-describedby={
            fieldErrors.keterangan ? 'inventory-notes-error' : undefined
          }
          onChange={(e) => {
            setNotes(e.target.value);
            clearFieldError('keterangan');
          }}
        />
        {fieldErrors.keterangan && (
          <p
            id="inventory-notes-error"
            className="text-[13px] text-destructive"
          >
            {fieldErrors.keterangan}
          </p>
        )}
      </div>

      {mode === 'masuk' && harvestContext && (
        <Alert variant="info">
          <Info className="mt-0.5 size-[18px] shrink-0" aria-hidden="true" />
          <span>
            Panen tercatat {harvestContext.fishCount} ekor /{' '}
            {formatKg(harvestContext.weightKg)} kg. Timbang dan hitung ulang
            ikan yang layak dijual; angka panen tidak disalin ke stok.
          </span>
        </Alert>
      )}

      {preview && (
        <div
          className={`grid gap-1 rounded-[var(--radius-control)] border px-4 py-3 text-[13px] ${
            preview.negative
              ? 'border-destructive bg-kematian-bg text-kematian-text'
              : 'border-border bg-muted text-foreground'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={preview.negative ? '' : 'text-muted-foreground'}>
              Perubahan:
            </span>
            <span className="font-mono font-medium">
              {formatSignedKg(preview.deltaWeightKg)} •{' '}
              {formatSignedFish(preview.deltaFishCount)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={preview.negative ? '' : 'text-muted-foreground'}>
              Saldo setelah mutasi:
            </span>
            <span className="font-mono font-semibold">
              {preview.negative
                ? 'Tidak boleh kurang dari 0'
                : `${formatKg(preview.nextWeightKg)} kg • ${preview.nextFishCount} ekor`}
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting && (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          )}
          {submitting ? 'Menyimpan…' : copy.submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function InventoryDialog({
  open,
  mode,
  sessionKey,
  product,
  initialNotes,
  initialReferenceId,
  harvestContext,
  onClose,
  onSuccess,
  onConflict,
}: {
  open: boolean;
  mode: ManualMovementReason | null;
  sessionKey: number;
  product: AdminProduct | null;
  initialNotes?: string | undefined;
  initialReferenceId?: string | undefined;
  harvestContext?: HarvestRestockContext | null | undefined;
  onClose: () => void;
  onSuccess: (result: RecordMovementResult) => void;
  onConflict?: (() => void) | undefined;
}) {
  const [submitting, setSubmitting] = useState(false);
  const activeMode = mode ?? 'masuk';
  const copy = DIALOG_COPY[activeMode];
  const isOpen = open && !!mode && !!product;

  return (
    <ActionSheet
      open={isOpen}
      onClose={onClose}
      dismissible={!submitting}
      title={copy.title}
      description={copy.description}
    >
      {isOpen && (
        <InventoryDialogForm
          key={`${mode}-${sessionKey}-${initialReferenceId ?? ''}-${initialNotes ?? ''}-${harvestContext?.weightKg ?? ''}-${harvestContext?.fishCount ?? ''}`}
          mode={mode}
          product={product}
          initialNotes={initialNotes}
          initialReferenceId={initialReferenceId}
          harvestContext={harvestContext}
          onClose={onClose}
          onSuccess={onSuccess}
          onConflict={onConflict}
          onSubmittingChange={setSubmitting}
        />
      )}
    </ActionSheet>
  );
}
