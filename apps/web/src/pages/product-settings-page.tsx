import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  describeProductError,
  updateAdminProduct,
  type AdminProduct,
} from '@/api/product';
import gurameFallback from '@/assets/gurame-fallback.jpg';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, UnitInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  buildWhatsappOrderMessage,
  buildWhatsappUrl,
  formatDecimalInput,
  formatKg,
  formatRupiah,
  hasMoreThanTwoDecimals,
  normalizeDecimalDisplay,
  normalizeWhatsappInput,
  parseDecimalInput,
  parseDecimalToHundredths,
} from '@/lib/format';

interface ProductFormValues {
  name: string;
  description: string;
  pricePerKgIdr: string;
  avgFishPerKg: string;
  minOrderKg: string;
  lowStockThresholdKg: string;
  imageUrl: string;
  whatsappNumber: string;
  storeAddress: string;
  operatingHours: string;
}

function toFormValues(product: AdminProduct): ProductFormValues {
  return {
    name: product.name,
    description: product.description,
    pricePerKgIdr: String(product.pricePerKgIdr),
    avgFishPerKg: formatDecimalInput(product.avgFishPerKg),
    minOrderKg: formatDecimalInput(product.minOrderKg),
    lowStockThresholdKg: formatDecimalInput(product.lowStockThresholdKg),
    imageUrl: product.imageUrl ?? '',
    whatsappNumber: product.whatsappNumber,
    storeAddress: product.storeAddress,
    operatingHours: product.operatingHours,
  };
}

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateForm(values: ProductFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!values.name.trim()) {
    errors.name = 'Nama produk wajib diisi.';
  } else if (values.name.trim().length > 120) {
    errors.name = 'Nama produk maksimal 120 karakter.';
  }

  if (values.description.trim().length > 2000) {
    errors.description = 'Deskripsi produk maksimal 2000 karakter.';
  }

  const trimmedPrice = values.pricePerKgIdr.trim();
  const price = /^\d+$/.test(trimmedPrice) ? Number(trimmedPrice) : Number.NaN;
  if (!Number.isSafeInteger(price) || price <= 0) {
    errors.pricePerKgIdr =
      'Harga per kilogram harus berupa angka bulat positif.';
  }

  if (hasMoreThanTwoDecimals(values.avgFishPerKg)) {
    errors.avgFishPerKg =
      'Rata-rata ikan per kg maksimal 2 angka di belakang koma.';
  } else {
    const avgFishHundredths = parseDecimalToHundredths(values.avgFishPerKg);
    const avgFish = avgFishHundredths / 100;
    if (!Number.isFinite(avgFish) || avgFish < 0.01) {
      errors.avgFishPerKg = 'Rata-rata ikan per kg minimal 0,01 ekor/kg.';
    } else if (avgFish > 999.99) {
      errors.avgFishPerKg = 'Rata-rata ikan per kg maksimal 999,99 ekor/kg.';
    }
  }

  if (hasMoreThanTwoDecimals(values.minOrderKg)) {
    errors.minOrderKg = 'Minimal pemesanan maksimal 2 angka di belakang koma.';
  } else {
    const minOrderHundredths = parseDecimalToHundredths(values.minOrderKg);
    const minOrder = minOrderHundredths / 100;
    if (!Number.isFinite(minOrder) || minOrder < 0.01) {
      errors.minOrderKg = 'Minimal pemesanan minimal 0,01 kg.';
    } else if (minOrder > 9999.99) {
      errors.minOrderKg = 'Minimal pemesanan maksimal 9.999,99 kg.';
    }
  }

  if (hasMoreThanTwoDecimals(values.lowStockThresholdKg)) {
    errors.lowStockThresholdKg =
      'Batas stok menipis maksimal 2 angka di belakang koma.';
  } else {
    const thresholdHundredths = parseDecimalToHundredths(
      values.lowStockThresholdKg,
    );
    const threshold = thresholdHundredths / 100;
    if (!Number.isFinite(threshold) || threshold < 0) {
      errors.lowStockThresholdKg = 'Batas stok menipis minimal 0 kg.';
    } else if (threshold > 99999999.99) {
      errors.lowStockThresholdKg =
        'Batas stok menipis melebihi batas maksimum.';
    }
  }

  const trimmedImage = values.imageUrl.trim();
  if (trimmedImage) {
    if (trimmedImage.length > 2048) {
      errors.imageUrl = 'URL foto maksimal 2048 karakter.';
    } else if (!isValidHttpUrl(trimmedImage)) {
      errors.imageUrl =
        'Masukkan URL foto http/https yang valid atau kosongkan.';
    }
  }

  const normalizedWa = normalizeWhatsappInput(values.whatsappNumber);
  if (!/^62[0-9]{7,13}$/.test(normalizedWa)) {
    errors.whatsappNumber =
      'Nomor WhatsApp harus valid (contoh: 6281234567890 atau 081234567890).';
  }

  if (values.storeAddress.trim().length > 500) {
    errors.storeAddress = 'Alamat toko maksimal 500 karakter.';
  }

  if (values.operatingHours.trim().length > 200) {
    errors.operatingHours = 'Jam operasional maksimal 200 karakter.';
  }

  return errors;
}

export function ProductSettingsPage() {
  const {
    product,
    loading,
    error: loadError,
    reload,
    setProduct,
  } = useAdminProduct();
  const [draft, setDraft] = useState<ProductFormValues | null>(null);
  const form = useMemo(
    () => draft ?? (product ? toFormValues(product) : null),
    [draft, product],
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCount, setErrorCount] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const errorAlertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (formError) {
      errorAlertRef.current?.focus();
    }
  }, [formError, errorCount]);

  const previewValues = useMemo(() => {
    const price = Number(
      form?.pricePerKgIdr.trim() ?? product?.pricePerKgIdr ?? 45000,
    );
    const avgFish = form
      ? parseDecimalInput(form.avgFishPerKg)
      : (product?.avgFishPerKg ?? 2.5);
    const safePrice =
      Number.isFinite(price) && price > 0 ? Math.round(price) : 0;
    const safeAvgFish = Number.isFinite(avgFish) && avgFish > 0 ? avgFish : 2.5;
    const sampleWeight = 3;
    const name = form?.name.trim() || 'Ikan Gurame Segar';
    const description =
      form?.description.trim() || 'Deskripsi produk akan tampil di sini.';
    const waDigits = normalizeWhatsappInput(
      form?.whatsappNumber ?? product?.whatsappNumber ?? '',
    );
    const waValid = /^62[0-9]{7,13}$/.test(waDigits);
    const waMessage = buildWhatsappOrderMessage({
      productName: name,
      weightKg: sampleWeight,
      pricePerKgIdr: safePrice,
      avgFishPerKg: safeAvgFish,
      pickupLabel: 'COD (Bayar di Tempat)',
      customerName: 'Budi',
    });
    const waUrl = waValid ? buildWhatsappUrl(waDigits, waMessage) : '';

    return {
      name,
      description,
      safePrice,
      waValid,
      waMessage,
      waUrl,
    };
  }, [form, product]);

  function updateField<K extends keyof ProductFormValues>(
    key: K,
    value: ProductFormValues[K],
  ) {
    setDraft((prev) => {
      const base = prev ?? (product ? toFormValues(product) : null);
      return base ? { ...base, [key]: value } : null;
    });
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (formError) setFormError(null);
  }

  function normalizeDecimalField(
    key: 'avgFishPerKg' | 'minOrderKg' | 'lowStockThresholdKg',
  ) {
    setDraft((prev) => {
      const base = prev ?? (product ? toFormValues(product) : null);
      if (!base) return null;
      const normalized = normalizeDecimalDisplay(base[key]);
      if (normalized === base[key]) return prev;
      return { ...base, [key]: normalized };
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || submitting.current) return;

    const normalizedForm: ProductFormValues = {
      ...form,
      avgFishPerKg: normalizeDecimalDisplay(form.avgFishPerKg),
      minOrderKg: normalizeDecimalDisplay(form.minOrderKg),
      lowStockThresholdKg: normalizeDecimalDisplay(form.lowStockThresholdKg),
    };
    if (
      normalizedForm.avgFishPerKg !== form.avgFishPerKg ||
      normalizedForm.minOrderKg !== form.minOrderKg ||
      normalizedForm.lowStockThresholdKg !== form.lowStockThresholdKg
    ) {
      setDraft(normalizedForm);
    }

    const errors = validateForm(normalizedForm);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError('Periksa kembali data yang Anda masukkan.');
      setErrorCount((c) => c + 1);
      return;
    }

    submitting.current = true;
    setSaving(true);
    setFormError(null);
    setFieldErrors({});

    try {
      const result = await updateAdminProduct({
        name: normalizedForm.name.trim(),
        description: normalizedForm.description.trim(),
        pricePerKgIdr: Math.round(Number(normalizedForm.pricePerKgIdr.trim())),
        avgFishPerKg:
          parseDecimalToHundredths(normalizedForm.avgFishPerKg) / 100,
        minOrderKg: parseDecimalToHundredths(normalizedForm.minOrderKg) / 100,
        lowStockThresholdKg:
          parseDecimalToHundredths(normalizedForm.lowStockThresholdKg) / 100,
        imageUrl: normalizedForm.imageUrl.trim() || null,
        whatsappNumber: normalizedForm.whatsappNumber.trim(),
        storeAddress: normalizedForm.storeAddress.trim(),
        operatingHours: normalizedForm.operatingHours.trim(),
      });
      setProduct(result.product);
      setDraft(null);
      setFailedImageUrl(null);
      toast.success(result.message);
    } catch (failure) {
      const described = describeProductError(failure);
      setFormError(described.message);
      setErrorCount((c) => c + 1);
      setFieldErrors(described.fields);
      toast.error(described.message);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  if (loading && !form) {
    return (
      <div className="flex items-center gap-3 py-12 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-5 animate-spin text-primary"
          aria-hidden="true"
        />
        Memuat pengaturan produk dan toko…
      </div>
    );
  }

  if (loadError && !form) {
    return (
      <Alert variant="warning" className="items-center justify-between">
        <span>{loadError}</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11 sm:min-h-9"
          onClick={() => {
            void reload();
          }}
        >
          Coba lagi
        </Button>
      </Alert>
    );
  }

  if (!form || !product) {
    return null;
  }

  const trimmedImageUrl = form.imageUrl.trim();
  const hasValidPreviewImage = isValidHttpUrl(trimmedImageUrl);
  const previewImageSrc =
    hasValidPreviewImage && trimmedImageUrl !== failedImageUrl
      ? trimmedImageUrl
      : gurameFallback;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="grid gap-6"
      aria-busy={saving}
    >
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
          Produk &amp; toko
        </h1>
        <p className="text-sm leading-[1.6] text-muted-foreground">
          Informasi ini tampil di halaman pelanggan dan pesan WhatsApp.
        </p>
      </div>

      {formError && (
        <Alert ref={errorAlertRef} tabIndex={-1} variant="destructive">
          <CircleAlert
            className="mt-0.5 size-[18px] shrink-0"
            aria-hidden="true"
          />
          <span>{formError}</span>
        </Alert>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Informasi Produk Gurame</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="name">Nama Produk</Label>
                <Input
                  id="name"
                  name="name"
                  required
                  value={form.name}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                  onChange={(e) => updateField('name', e.target.value)}
                />
                {fieldErrors.name && (
                  <p id="name-error" className="text-[13px] text-destructive">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="description">
                  Deskripsi Produk{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Textarea
                  id="description"
                  name="description"
                  rows={3}
                  value={form.description}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.description}
                  aria-describedby={
                    fieldErrors.description ? 'description-error' : undefined
                  }
                  onChange={(e) => updateField('description', e.target.value)}
                />
                {fieldErrors.description && (
                  <p
                    id="description-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.description}
                  </p>
                )}
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor="pricePerKgIdr">Harga per Kilogram</Label>
                  <UnitInput
                    id="pricePerKgIdr"
                    name="pricePerKgIdr"
                    type="text"
                    inputMode="numeric"
                    required
                    unit="Rp"
                    value={form.pricePerKgIdr}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.pricePerKgIdr}
                    aria-describedby={
                      fieldErrors.pricePerKgIdr
                        ? 'pricePerKgIdr-error'
                        : undefined
                    }
                    onChange={(e) =>
                      updateField('pricePerKgIdr', e.target.value)
                    }
                  />
                  {fieldErrors.pricePerKgIdr && (
                    <p
                      id="pricePerKgIdr-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.pricePerKgIdr}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="avgFishPerKg">Rata-rata Ikan per Kg</Label>
                  <UnitInput
                    id="avgFishPerKg"
                    name="avgFishPerKg"
                    type="text"
                    inputMode="decimal"
                    placeholder="2,50"
                    required
                    unit="ekor/kg"
                    value={form.avgFishPerKg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.avgFishPerKg}
                    aria-describedby={
                      fieldErrors.avgFishPerKg
                        ? 'avgFishPerKg-error'
                        : undefined
                    }
                    onBlur={() => normalizeDecimalField('avgFishPerKg')}
                    onChange={(e) =>
                      updateField('avgFishPerKg', e.target.value)
                    }
                  />
                  {fieldErrors.avgFishPerKg && (
                    <p
                      id="avgFishPerKg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.avgFishPerKg}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="minOrderKg">Minimal Pemesanan</Label>
                  <UnitInput
                    id="minOrderKg"
                    name="minOrderKg"
                    type="text"
                    inputMode="decimal"
                    placeholder="1,00"
                    required
                    unit="kg"
                    value={form.minOrderKg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.minOrderKg}
                    aria-describedby={
                      fieldErrors.minOrderKg ? 'minOrderKg-error' : undefined
                    }
                    onBlur={() => normalizeDecimalField('minOrderKg')}
                    onChange={(e) => updateField('minOrderKg', e.target.value)}
                  />
                  {fieldErrors.minOrderKg && (
                    <p
                      id="minOrderKg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.minOrderKg}
                    </p>
                  )}
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="lowStockThresholdKg">
                    Batas Stok Menipis
                  </Label>
                  <UnitInput
                    id="lowStockThresholdKg"
                    name="lowStockThresholdKg"
                    type="text"
                    inputMode="decimal"
                    placeholder="10,00"
                    required
                    unit="kg"
                    value={form.lowStockThresholdKg}
                    disabled={saving}
                    aria-invalid={!!fieldErrors.lowStockThresholdKg}
                    aria-describedby={
                      fieldErrors.lowStockThresholdKg
                        ? 'lowStockThresholdKg-error'
                        : undefined
                    }
                    onBlur={() => normalizeDecimalField('lowStockThresholdKg')}
                    onChange={(e) =>
                      updateField('lowStockThresholdKg', e.target.value)
                    }
                  />
                  {fieldErrors.lowStockThresholdKg && (
                    <p
                      id="lowStockThresholdKg-error"
                      className="text-[13px] text-destructive"
                    >
                      {fieldErrors.lowStockThresholdKg}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="imageUrl">
                  URL Foto Produk{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="imageUrl"
                  name="imageUrl"
                  type="url"
                  placeholder="Foto bawaan aktif"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={form.imageUrl}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.imageUrl}
                  aria-describedby={[
                    'imageUrl-hint',
                    fieldErrors.imageUrl ? 'imageUrl-error' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onChange={(e) => {
                    setFailedImageUrl(null);
                    updateField('imageUrl', e.target.value);
                  }}
                />
                {fieldErrors.imageUrl && (
                  <p
                    id="imageUrl-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.imageUrl}
                  </p>
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setFailedImageUrl(null);
                  updateField('imageUrl', '');
                }}
              >
                Gunakan foto bawaan
              </Button>
              <p
                id="imageUrl-hint"
                className="text-[13px] leading-[1.6] text-muted-foreground"
              >
                Foto bawaan ditampilkan jika URL kosong atau gagal dimuat.
              </p>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kontak WhatsApp &amp; Informasi Toko</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="whatsappNumber">Nomor WhatsApp Tujuan</Label>
                <Input
                  id="whatsappNumber"
                  name="whatsappNumber"
                  type="tel"
                  inputMode="tel"
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="font-mono"
                  value={form.whatsappNumber}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.whatsappNumber}
                  aria-describedby={
                    fieldErrors.whatsappNumber
                      ? 'whatsappNumber-error'
                      : undefined
                  }
                  onChange={(e) =>
                    updateField('whatsappNumber', e.target.value)
                  }
                />
                {fieldErrors.whatsappNumber && (
                  <p
                    id="whatsappNumber-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.whatsappNumber}
                  </p>
                )}
              </div>

              {previewValues.waValid ? (
                <Button variant="outline" asChild>
                  <a
                    href={previewValues.waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ArrowUpRight aria-hidden="true" />
                    Tes Buka Link WA
                  </a>
                </Button>
              ) : (
                <Button type="button" variant="outline" disabled>
                  <ArrowUpRight aria-hidden="true" />
                  Tes Buka Link WA
                </Button>
              )}

              <div className="grid gap-2">
                <Label htmlFor="storeAddress">
                  Alamat Toko / Kolam{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="storeAddress"
                  name="storeAddress"
                  value={form.storeAddress}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.storeAddress}
                  aria-describedby={
                    fieldErrors.storeAddress ? 'storeAddress-error' : undefined
                  }
                  onChange={(e) => updateField('storeAddress', e.target.value)}
                />
                {fieldErrors.storeAddress && (
                  <p
                    id="storeAddress-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.storeAddress}
                  </p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="operatingHours">
                  Jam Operasional{' '}
                  <span className="font-normal text-muted-foreground">
                    (opsional)
                  </span>
                </Label>
                <Input
                  id="operatingHours"
                  name="operatingHours"
                  className="font-mono"
                  value={form.operatingHours}
                  disabled={saving}
                  aria-invalid={!!fieldErrors.operatingHours}
                  aria-describedby={
                    fieldErrors.operatingHours
                      ? 'operatingHours-error'
                      : undefined
                  }
                  onChange={(e) =>
                    updateField('operatingHours', e.target.value)
                  }
                />
                {fieldErrors.operatingHours && (
                  <p
                    id="operatingHours-error"
                    className="text-[13px] text-destructive"
                  >
                    {fieldErrors.operatingHours}
                  </p>
                )}
              </div>
            </div>
          </Card>
        </div>

        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Pratinjau Toko</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <img
                src={previewImageSrc}
                alt={`Pratinjau foto ${previewValues.name}`}
                width={800}
                height={600}
                decoding="async"
                onError={() => {
                  if (hasValidPreviewImage) setFailedImageUrl(trimmedImageUrl);
                }}
                className="h-[220px] w-full rounded-[var(--radius-control)] object-cover"
              />
              <h3 className="text-lg leading-[1.35] font-semibold tracking-[-0.02em]">
                {previewValues.name}
              </h3>
              <p className="font-mono text-[23px] font-semibold">
                {formatRupiah(previewValues.safePrice)} / kg
              </p>
              <Badge
                variant={product.availableWeightKg > 0 ? 'masuk' : 'neutral'}
                className="font-mono"
              >
                {product.availableWeightKg > 0
                  ? `${formatKg(product.availableWeightKg)} kg tersedia`
                  : 'Stok sedang kosong'}
              </Badge>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                {previewValues.description}
              </p>
              <Button
                type="button"
                className="w-full cursor-not-allowed opacity-90"
                aria-disabled="true"
                onClick={(e) => e.preventDefault()}
              >
                Hitung &amp; Pesan Sekarang
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Pratinjau Pesan WhatsApp</CardTitle>
            </CardHeader>
            <div className="grid gap-4">
              <div className="rounded-[var(--radius-control)] bg-muted p-4">
                <pre className="m-0 font-mono text-[13px] leading-[1.7] whitespace-pre-wrap text-foreground">
                  {previewValues.waMessage}
                </pre>
              </div>
              <p className="text-[13px] leading-[1.6] text-muted-foreground">
                Pesan berisi estimasi. Harga akhir mengikuti berat aktual.
              </p>
            </div>
          </Card>
        </div>
      </div>

      <Card className="flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
        <p className="text-[13px] leading-[1.6] text-muted-foreground">
          Perubahan berlaku setelah disimpan.
        </p>
        <Button type="submit" disabled={saving}>
          {saving ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <Check aria-hidden="true" />
          )}
          {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
        </Button>
      </Card>
    </form>
  );
}
