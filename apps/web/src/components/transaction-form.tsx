import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  ArrowRight,
  Check,
  CircleAlert,
  LoaderCircle,
  Scale,
} from 'lucide-react';
import { toast } from 'sonner';
import type { ManualMovementReason } from '@/api/inventory';
import type { AdminProduct } from '@/api/product';
import {
  createTransaction,
  describeTransactionError,
  type CreateTransactionPayload,
  type PickupMethod,
  type SaveTransactionResult,
} from '@/api/transaction';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  calculateCashInflowIdr,
  formatKg,
  formatRupiah,
  getTodayJakartaYmd,
  hasMoreThanTwoDecimals,
  isValidYmd,
  normalizeDecimalDisplay,
  parseDecimalToHundredths,
  parsePositiveIntegerInput,
  PICKUP_METHOD_OPTIONS,
} from '@/lib/format';
import { cn } from '@/lib/utils';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;
const MAX_PRICE_PER_KG_IDR = 1_000_000_000;

export interface TransactionFormHandle {
  clearStockErrors: () => void;
}

function validateTransactionDateField(
  value: string,
  todayYmd: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Tanggal transaksi wajib diisi.';
  if (!isValidYmd(trimmed)) return 'Tanggal transaksi tidak valid.';
  if (trimmed > todayYmd) {
    return 'Tanggal transaksi tidak boleh melebihi hari ini.';
  }
  return null;
}

function validateWeightInput(rawNormalized: string): {
  weightKg: number;
  error: string | null;
} {
  if (hasMoreThanTwoDecimals(rawNormalized)) {
    return {
      weightKg: Number.NaN,
      error: 'Berat terjual (kg) maksimal 2 angka di belakang koma.',
    };
  }
  const weightHundredths = parseDecimalToHundredths(rawNormalized);
  const weightKg = weightHundredths / 100;
  if (!Number.isFinite(weightKg) || weightHundredths < 1) {
    return {
      weightKg: Number.NaN,
      error: 'Berat terjual (kg) minimal 0,01 kg.',
    };
  }
  if (weightHundredths > MAX_WEIGHT_HUNDREDTHS) {
    return {
      weightKg: Number.NaN,
      error: 'Berat terjual (kg) melebihi batas maksimum.',
    };
  }
  return { weightKg, error: null };
}

function validatePositiveWholeInput(
  raw: string,
  labels: {
    formatError: string;
    minError: string;
    maxError: string;
  },
  maxValue: number,
): { value: number; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: Number.NaN, error: labels.minError };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: Number.NaN, error: labels.formatError };
  }
  const parsed = parsePositiveIntegerInput(trimmed);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return { value: parsed, error: labels.minError };
  }
  if (parsed > maxValue) {
    return { value: parsed, error: labels.maxError };
  }
  return { value: parsed, error: null };
}

export function TransactionForm({
  product,
  dateInputRef,
  formHandleRef,
  onOpenStockDialog,
  onInsufficientStock,
  onSuccess,
}: {
  product: AdminProduct;
  dateInputRef: RefObject<HTMLInputElement | null>;
  formHandleRef: RefObject<TransactionFormHandle | null>;
  onOpenStockDialog: (mode: ManualMovementReason) => void;
  onInsufficientStock: () => void;
  onSuccess: (result: SaveTransactionResult) => void;
}) {
  const idPrefix = useId();
  const [todayYmd, setTodayYmd] = useState(() => getTodayJakartaYmd());
  const [transactionDate, setTransactionDate] = useState(todayYmd);
  const [buyerName, setBuyerName] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [fishInput, setFishInput] = useState('');
  const [priceOverride, setPriceOverride] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [pickupMethod, setPickupMethod] = useState<PickupMethod>('cod');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const errorAlertRef = useRef<HTMLDivElement>(null);
  const dateDirtyRef = useRef(false);
  const editedFieldsRef = useRef<Set<string>>(new Set());
  const inFlight = useRef(false);

  const priceInput = priceOverride ?? String(product.pricePerKgIdr);

  useEffect(() => {
    const syncToday = () => {
      const current = getTodayJakartaYmd();
      setTodayYmd((prev) => {
        if (prev !== current && !dateDirtyRef.current) {
          setTransactionDate(current);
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
  }, []);

  useEffect(() => {
    if (formError) {
      errorAlertRef.current?.focus();
    }
  }, [formError, errorCount]);

  useImperativeHandle(
    formHandleRef,
    () => ({
      clearStockErrors() {
        setFormError(null);
        setFieldErrors((prev) => {
          if (!prev.weightKg && !prev.fishCount) return prev;
          const next = { ...prev };
          delete next.weightKg;
          delete next.fishCount;
          return next;
        });
      },
    }),
    [],
  );

  const parsedWeightHundredths = useMemo(
    () => parseDecimalToHundredths(normalizeDecimalDisplay(weightInput)),
    [weightInput],
  );
  const parsedFishCount = useMemo(
    () => parsePositiveIntegerInput(fishInput),
    [fishInput],
  );
  const parsedPricePerKg = useMemo(
    () => parsePositiveIntegerInput(priceInput),
    [priceInput],
  );

  const liveCashInflow = useMemo(
    () => calculateCashInflowIdr(parsedWeightHundredths, parsedPricePerKg),
    [parsedPricePerKg, parsedWeightHundredths],
  );

  const stockEvaluation = useMemo(() => {
    const availableWeightHundredths = Math.round(
      product.availableWeightKg * 100,
    );
    const hasWeight =
      Number.isFinite(parsedWeightHundredths) && parsedWeightHundredths > 0;
    const hasFish = Number.isFinite(parsedFishCount) && parsedFishCount > 0;

    const weightExceeded =
      hasWeight && parsedWeightHundredths > availableWeightHundredths;
    const fishExceeded =
      hasFish && parsedFishCount > product.availableFishCount;

    const nextWeightKg =
      hasWeight && !weightExceeded
        ? (availableWeightHundredths - parsedWeightHundredths) / 100
        : null;
    const nextFishCount =
      hasFish && !fishExceeded
        ? product.availableFishCount - parsedFishCount
        : null;

    return {
      weightExceeded,
      fishExceeded,
      enteredWeightKg: hasWeight ? parsedWeightHundredths / 100 : 0,
      enteredFishCount: hasFish ? parsedFishCount : 0,
      nextWeightKg,
      nextFishCount,
    };
  }, [parsedFishCount, parsedWeightHundredths, product]);

  const clearFieldError = useCallback(
    (field: string) => {
      if (fieldErrors[field]) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
      if (formError) setFormError(null);
    },
    [fieldErrors, formError],
  );

  const setSingleFieldError = useCallback(
    (field: string, error: string | null) => {
      setFieldErrors((prev) => {
        if (!error) {
          if (!prev[field]) return prev;
          const next = { ...prev };
          delete next[field];
          return next;
        }
        return { ...prev, [field]: error };
      });
    },
    [],
  );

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

    const dateError = validateTransactionDateField(
      transactionDate,
      currentToday,
    );
    if (dateError) errors.transactionDate = dateError;

    const weightCheck = validateWeightInput(normalizedWeight);
    if (weightCheck.error) errors.weightKg = weightCheck.error;

    const fishCheck = validatePositiveWholeInput(
      fishInput,
      {
        formatError: 'Jumlah ikan terjual harus berupa bilangan bulat.',
        minError: 'Jumlah ikan terjual minimal 1 ekor.',
        maxError: 'Jumlah ikan terjual melebihi batas maksimum.',
      },
      MAX_FISH_COUNT,
    );
    if (fishCheck.error) errors.fishCount = fishCheck.error;

    const priceCheck = validatePositiveWholeInput(
      priceInput,
      {
        formatError:
          'Harga per kg harus berupa bilangan bulat (tanpa titik atau koma).',
        minError: 'Harga per kg minimal Rp 1.',
        maxError: 'Harga per kg melebihi batas maksimum.',
      },
      MAX_PRICE_PER_KG_IDR,
    );
    if (priceCheck.error) errors.pricePerKgIdr = priceCheck.error;

    const trimmedBuyer = buyerName.trim();
    if (trimmedBuyer.length > 120) {
      errors.buyerName = 'Nama pembeli maksimal 120 karakter.';
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes.length > 1000) {
      errors.notes = 'Catatan transaksi maksimal 1000 karakter.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Periksa kembali data transaksi yang Anda masukkan.');
      setErrorCount((c) => c + 1);
      return;
    }

    if (stockEvaluation.weightExceeded || stockEvaluation.fishExceeded) {
      setFormError(
        'Stok tidak mencukupi untuk transaksi ini. Tambah atau koreksi stok terlebih dahulu.',
      );
      setErrorCount((c) => c + 1);
      return;
    }

    const payload: CreateTransactionPayload = {
      transactionDate: transactionDate.trim(),
      fishCount: fishCheck.value,
      weightKg: weightCheck.weightKg,
      pricePerKgIdr: priceCheck.value,
      pickupMethod,
      buyerName: trimmedBuyer,
      notes: trimmedNotes,
    };

    inFlight.current = true;
    setSubmitting(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const result = await createTransaction(payload);
      toast.success(result.message);

      const freshToday = getTodayJakartaYmd();
      setTodayYmd(freshToday);
      setTransactionDate(freshToday);
      dateDirtyRef.current = false;
      editedFieldsRef.current.clear();
      setPriceOverride(null);
      setBuyerName('');
      setWeightInput('');
      setFishInput('');
      setNotes('');

      onSuccess(result);
    } catch (failure) {
      const described = describeTransactionError(failure);
      setFormError(described.message);
      setErrorCount((c) => c + 1);
      setFieldErrors(described.fields);
      toast.error(described.message);
      if (described.code === 'INSUFFICIENT_INVENTORY') {
        onInsufficientStock();
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  const priceModified =
    priceOverride !== null &&
    priceOverride.trim() !== String(product.pricePerKgIdr);
  const hasInsufficientStock =
    stockEvaluation.weightExceeded || stockEvaluation.fishExceeded;

  const weightAlertId = `${idPrefix}-stock-weight-alert`;
  const fishAlertId = `${idPrefix}-stock-fish-alert`;
  const weightDescribedBy =
    [
      fieldErrors.weightKg ? `${idPrefix}-weight-error` : null,
      stockEvaluation.weightExceeded ? weightAlertId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;
  const fishDescribedBy =
    [
      fieldErrors.fishCount ? `${idPrefix}-fish-error` : null,
      stockEvaluation.fishExceeded ? fishAlertId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <Card className="gap-4 p-5 md:p-6">
      <h2
        id="create-transaction-heading"
        className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]"
      >
        Catat Transaksi Penjualan
      </h2>

      <Badge
        variant={product.availableWeightKg > 0 ? 'masuk' : 'neutral'}
        className="font-mono"
      >
        Stok tersedia: {formatKg(product.availableWeightKg)} kg •{' '}
        {product.availableFishCount} ekor
      </Badge>

      <form
        noValidate
        aria-labelledby="create-transaction-heading"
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

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-date`}>Tanggal Transaksi</Label>
            <Input
              ref={dateInputRef}
              id={`${idPrefix}-date`}
              name="transactionDate"
              type="date"
              required
              max={todayYmd}
              value={transactionDate}
              disabled={submitting}
              className="font-mono"
              aria-invalid={!!fieldErrors.transactionDate}
              aria-describedby={
                fieldErrors.transactionDate
                  ? `${idPrefix}-date-error`
                  : undefined
              }
              onBlur={() => {
                if (editedFieldsRef.current.has('transactionDate')) {
                  setSingleFieldError(
                    'transactionDate',
                    validateTransactionDateField(
                      transactionDate,
                      getTodayJakartaYmd(),
                    ),
                  );
                }
              }}
              onChange={(e) => {
                dateDirtyRef.current = true;
                editedFieldsRef.current.add('transactionDate');
                setTransactionDate(e.target.value);
                clearFieldError('transactionDate');
              }}
            />
            {fieldErrors.transactionDate && (
              <p
                id={`${idPrefix}-date-error`}
                className="text-[13px] text-destructive"
              >
                {fieldErrors.transactionDate}
              </p>
            )}
          </div>

          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-buyer`}>Nama Pembeli (opsional)</Label>
            <Input
              id={`${idPrefix}-buyer`}
              name="buyerName"
              type="text"
              maxLength={120}
              placeholder="Budi Santoso"
              value={buyerName}
              disabled={submitting}
              aria-invalid={!!fieldErrors.buyerName}
              aria-describedby={
                fieldErrors.buyerName ? `${idPrefix}-buyer-error` : undefined
              }
              onChange={(e) => {
                setBuyerName(e.target.value);
                clearFieldError('buyerName');
              }}
            />
            {fieldErrors.buyerName && (
              <p
                id={`${idPrefix}-buyer-error`}
                className="text-[13px] text-destructive"
              >
                {fieldErrors.buyerName}
              </p>
            )}
          </div>

          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-weight`}>Berat Terjual</Label>
            <UnitInput
              id={`${idPrefix}-weight`}
              name="weightKg"
              type="text"
              inputMode="decimal"
              required
              placeholder="3,10"
              unit="kg"
              value={weightInput}
              disabled={submitting}
              aria-invalid={
                !!fieldErrors.weightKg || stockEvaluation.weightExceeded
              }
              aria-describedby={weightDescribedBy}
              onBlur={() => {
                const normalized = normalizeDecimalDisplay(weightInput);
                if (normalized !== weightInput) {
                  setWeightInput(normalized);
                }
                if (editedFieldsRef.current.has('weightKg')) {
                  setSingleFieldError(
                    'weightKg',
                    validateWeightInput(normalized).error,
                  );
                }
              }}
              onChange={(e) => {
                editedFieldsRef.current.add('weightKg');
                setWeightInput(e.target.value);
                clearFieldError('weightKg');
              }}
            />
            {fieldErrors.weightKg && (
              <p
                id={`${idPrefix}-weight-error`}
                className="text-[13px] text-destructive"
              >
                {fieldErrors.weightKg}
              </p>
            )}
          </div>

          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-fish`}>Jumlah Ikan Terjual</Label>
            <UnitInput
              id={`${idPrefix}-fish`}
              name="fishCount"
              type="text"
              inputMode="numeric"
              required
              placeholder="7"
              unit="ekor"
              value={fishInput}
              disabled={submitting}
              aria-invalid={
                !!fieldErrors.fishCount || stockEvaluation.fishExceeded
              }
              aria-describedby={fishDescribedBy}
              onBlur={() => {
                if (editedFieldsRef.current.has('fishCount')) {
                  setSingleFieldError(
                    'fishCount',
                    validatePositiveWholeInput(
                      fishInput,
                      {
                        formatError:
                          'Jumlah ikan terjual harus berupa bilangan bulat.',
                        minError: 'Jumlah ikan terjual minimal 1 ekor.',
                        maxError:
                          'Jumlah ikan terjual melebihi batas maksimum.',
                      },
                      MAX_FISH_COUNT,
                    ).error,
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

          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-price`}>Harga per Kg</Label>
            <UnitInput
              id={`${idPrefix}-price`}
              name="pricePerKgIdr"
              type="text"
              inputMode="numeric"
              required
              placeholder={String(product.pricePerKgIdr)}
              unit="Rp"
              value={priceInput}
              disabled={submitting}
              aria-invalid={!!fieldErrors.pricePerKgIdr}
              aria-describedby={
                fieldErrors.pricePerKgIdr
                  ? `${idPrefix}-price-error`
                  : `${idPrefix}-price-hint`
              }
              onBlur={() => {
                if (editedFieldsRef.current.has('pricePerKgIdr')) {
                  setSingleFieldError(
                    'pricePerKgIdr',
                    validatePositiveWholeInput(
                      priceInput,
                      {
                        formatError:
                          'Harga per kg harus berupa bilangan bulat (tanpa titik atau koma).',
                        minError: 'Harga per kg minimal Rp 1.',
                        maxError: 'Harga per kg melebihi batas maksimum.',
                      },
                      MAX_PRICE_PER_KG_IDR,
                    ).error,
                  );
                }
              }}
              onChange={(e) => {
                editedFieldsRef.current.add('pricePerKgIdr');
                setPriceOverride(e.target.value);
                clearFieldError('pricePerKgIdr');
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                id={`${idPrefix}-price-hint`}
                className="text-[13px] leading-[1.6] text-muted-foreground"
              >
                Harga produk • dapat diubah sesuai kesepakatan
              </p>
              {priceModified && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setPriceOverride(null);
                    clearFieldError('pricePerKgIdr');
                  }}
                  className="cursor-pointer text-[13px] font-medium text-primary hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  Reset ke harga produk
                </button>
              )}
            </div>
            {fieldErrors.pricePerKgIdr && (
              <p
                id={`${idPrefix}-price-error`}
                className="text-[13px] text-destructive"
              >
                {fieldErrors.pricePerKgIdr}
              </p>
            )}
          </div>

          <div className="grid content-start gap-2">
            <Label htmlFor={`${idPrefix}-notes`}>Catatan (opsional)</Label>
            <Input
              id={`${idPrefix}-notes`}
              name="notes"
              type="text"
              maxLength={1000}
              placeholder="Gurame dibersihkan; COD pukul 11.00"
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
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium text-foreground">
            Metode Pengambilan
          </legend>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            {PICKUP_METHOD_OPTIONS.map((option) => {
              const optionId = `${idPrefix}-pickup-${option.value}`;
              const selected = pickupMethod === option.value;
              return (
                <label
                  key={option.value}
                  htmlFor={optionId}
                  className={cn(
                    'flex min-h-12 cursor-pointer items-center rounded-[var(--radius-control)] border px-3 py-3 text-left text-[13px] font-medium transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50',
                    selected
                      ? 'border-primary bg-accent text-foreground'
                      : 'border-input bg-card text-foreground hover:bg-muted',
                  )}
                >
                  <input
                    id={optionId}
                    type="radio"
                    name="pickupMethod"
                    value={option.value}
                    checked={selected}
                    disabled={submitting}
                    onChange={() => setPickupMethod(option.value)}
                    className="sr-only"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-2 rounded-[var(--radius-control)] bg-accent p-5">
          <span className="text-[13px] leading-[1.6] text-muted-foreground">
            Total Kas Masuk • dihitung otomatis
          </span>
          <span className="font-mono text-[17px] font-semibold text-foreground md:text-2xl">
            {liveCashInflow !== null
              ? `${formatKg(parsedWeightHundredths / 100)} kg × ${formatRupiah(parsedPricePerKg)} = ${formatRupiah(liveCashInflow)}`
              : '—'}
          </span>
        </div>

        {hasInsufficientStock && (
          <div className="grid gap-3">
            {stockEvaluation.weightExceeded && (
              <Alert id={weightAlertId} variant="destructive">
                <CircleAlert
                  className="mt-0.5 size-[18px] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Berat transaksi ({formatKg(stockEvaluation.enteredWeightKg)}{' '}
                  kg) melebihi stok siap jual (
                  {formatKg(product.availableWeightKg)} kg). Tambah atau koreksi
                  stok terlebih dahulu.
                </span>
              </Alert>
            )}
            {stockEvaluation.fishExceeded && (
              <Alert id={fishAlertId} variant="destructive">
                <CircleAlert
                  className="mt-0.5 size-[18px] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Jumlah ikan ({stockEvaluation.enteredFishCount} ekor) melebihi
                  stok hidup ({product.availableFishCount} ekor).
                </span>
              </Alert>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenStockDialog('restock')}
              >
                <ArrowRight aria-hidden="true" />
                Tambah Stok Jual
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenStockDialog('correction')}
              >
                <Scale aria-hidden="true" />
                Koreksi Stok
              </Button>
            </div>
            <p className="text-[13px] leading-[1.6] text-muted-foreground">
              Transaksi belum tersimpan. Saldo stok tidak berubah.
            </p>
          </div>
        )}

        <p className="font-mono text-[13px] leading-[1.6] text-muted-foreground">
          {stockEvaluation.nextWeightKg !== null &&
          stockEvaluation.nextFishCount !== null
            ? `Simpan transaksi mengurangi berat dan jumlah ikan sekaligus. Saldo setelah transaksi: ${formatKg(stockEvaluation.nextWeightKg)} kg • ${stockEvaluation.nextFishCount} ekor.`
            : `Simpan transaksi mengurangi berat dan jumlah ikan sekaligus. Stok saat ini: ${formatKg(product.availableWeightKg)} kg • ${product.availableFishCount} ekor.`}
        </p>

        <Button type="submit" disabled={submitting} className="w-full">
          {submitting ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Check aria-hidden="true" />
          )}
          {submitting ? 'Menyimpan…' : 'Simpan Transaksi'}
        </Button>
      </form>
    </Card>
  );
}
