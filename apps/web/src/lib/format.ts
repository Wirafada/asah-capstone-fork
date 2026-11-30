export function formatRupiahDigits(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return safe.toLocaleString('id-ID');
}

export function formatRupiah(amount: number): string {
  return `Rp ${formatRupiahDigits(amount)}`;
}

export function formatKg(weightKg: number): string {
  const safe = Number.isFinite(weightKg) ? weightKg : 0;
  return safe.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatFishRange(
  weightKg: number,
  avgFishPerKg: number,
): string {
  const estimated = Math.max(1, Math.round(weightKg * avgFishPerKg));
  const min = Math.max(1, estimated - 1);
  const max = estimated + 1;
  return min === max ? `~${min} ekor` : `~${min}–${max} ekor`;
}

export function parseDecimalInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return Number.NaN;
  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

export function formatDecimalInput(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const normalized = Object.is(safe, -0) || safe === 0 ? 0 : safe;
  return normalized.toFixed(decimals).replace('.', ',');
}

export function normalizeDecimalDisplay(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.includes(',') && /^[+-]?\d+\.\d*$/.test(trimmed)) {
    return trimmed.replace('.', ',');
  }
  return trimmed;
}

export function hasMoreThanTwoDecimals(raw: string): boolean {
  return /^[+-]?\d+[.,]\d{3,}$/.test(raw.trim());
}

export function parseDecimalToHundredths(raw: string): number {
  const match = /^([+-])?(\d+)(?:[.,](\d{1,2}))?$/.exec(raw.trim());
  if (!match) return Number.NaN;
  const [, sign, intPart = '0', fracPart = ''] = match;
  const whole = Number.parseInt(intPart, 10);
  const cents = Number.parseInt(fracPart.padEnd(2, '0'), 10);
  const magnitude = whole * 100 + cents;
  if (!Number.isSafeInteger(magnitude)) return Number.NaN;
  return sign === '-' ? -magnitude : magnitude;
}

export function numberToHundredths(value: number): number {
  return Math.round(value * 100);
}

export function normalizeWhatsappInput(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  const withoutPlus = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  return withoutPlus.startsWith('0')
    ? `62${withoutPlus.slice(1)}`
    : withoutPlus;
}

export function buildWhatsappOrderMessage(params: {
  productName: string;
  weightKg: number;
  pricePerKgIdr: number;
  avgFishPerKg: number;
  pickupLabel?: string;
  customerName?: string;
  availableWeightKg?: number;
}): string {
  const weightHundredths = numberToHundredths(params.weightKg);
  const weightFormatted = params.weightKg.toFixed(2);
  const fishEstimate = formatFishRange(params.weightKg, params.avgFishPerKg);
  const totalIdr =
    calculateCashInflowIdr(weightHundredths, params.pricePerKgIdr) ??
    Math.round(params.weightKg * params.pricePerKgIdr);
  const totalEstimate = formatRupiah(totalIdr);
  const pricePerKg = formatRupiah(params.pricePerKgIdr);
  const pickup = params.pickupLabel ?? 'COD (Bayar di Tempat)';
  const customer = (params.customerName ?? 'Budi').trim();
  const available = params.availableWeightKg;
  const stockNote =
    available !== undefined &&
    available > 0 &&
    weightHundredths > numberToHundredths(available)
      ? `Pesanan saya melebihi stok siap jual di website (${available.toFixed(2)} kg). Apakah bisa dipenuhi?`
      : '';

  return [
    `Halo Admin, saya ingin memesan *${params.productName}*.`,
    '',
    `• Berat pesanan: ${weightFormatted} kg (estimasi ${fishEstimate})`,
    `• Estimasi harga: ${totalEstimate} (${pricePerKg}/kg)`,
    `• Metode pengambilan: ${pickup}`,
    ...(customer ? [`• Nama pemesan: ${customer}`] : []),
    ...(stockNote ? ['', stockNote] : []),
    '',
    'Mohon info ketersediaan dan total akhirnya setelah ditimbang ya. Terima kasih!',
  ].join('\n');
}

export function buildWhatsappStockInquiryMessage(params: {
  productName: string;
  weightKg?: number;
}): string {
  const weight = params.weightKg;
  const request =
    weight !== undefined && Number.isFinite(weight) && weight > 0
      ? `Kapan stok siap jual tersedia kembali untuk pesanan sekitar ${weight.toFixed(2)} kg?`
      : 'Kapan stok siap jual tersedia kembali?';

  return `Halo Admin, saya melihat stok *${params.productName}* di website sedang habis. ${request} Terima kasih!`;
}

export function buildWhatsappUrl(phone: string, message: string): string {
  const normalized = normalizeWhatsappInput(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function formatSignedKg(deltaKg: number): string {
  const rounded = Math.round(deltaKg * 100) / 100;
  if (rounded === 0) return '0,00 kg';
  const abs = formatKg(Math.abs(rounded));
  return rounded > 0 ? `+${abs} kg` : `−${abs} kg`;
}

export function formatSignedFish(deltaFish: number): string {
  const rounded = Math.trunc(deltaFish);
  if (rounded === 0) return '0 ekor';
  const abs = Math.abs(rounded).toLocaleString('id-ID');
  return rounded > 0 ? `+${abs} ekor` : `−${abs} ekor`;
}

export function formatActualAverage(
  weightKg: number,
  fishCount: number,
): { kgPerFish: string; fishPerKg: string } | null {
  if (weightKg <= 0 || fishCount <= 0) return null;
  const kgPerFishValue = weightKg / fishCount;
  const fishPerKgValue = fishCount / weightKg;
  return {
    kgPerFish: `${kgPerFishValue.toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} kg/ekor`,
    fishPerKg: `~${fishPerKgValue.toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} ekor/kg`,
  };
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const JAKARTA_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function getJakartaParts(date: Date) {
  const parts = JAKARTA_FORMATTER.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '00';
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
  };
}

export function formatMovementTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const { day, month, hour, minute } = getJakartaParts(date);
  const monthLabel = SHORT_MONTHS_ID[Number(month) - 1] ?? month;
  return `${Number(day)} ${monthLabel} ${hour}.${minute}`;
}

export function getTodayJakartaYmd(now: Date = new Date()): string {
  const { year, month, day } = getJakartaParts(now);
  return `${year}-${month}-${day}`;
}

export function getJakartaDateRangePreset(
  preset: 'month' | 'today' | '7d' | '30d',
  now: Date = new Date(),
): { dateFrom: string; dateTo: string } {
  const endParts = getJakartaParts(now);
  const endYmd = `${endParts.year}-${endParts.month}-${endParts.day}`;
  if (preset === 'month') {
    return {
      dateFrom: `${endParts.year}-${endParts.month}-01`,
      dateTo: endYmd,
    };
  }
  if (preset === 'today') {
    return { dateFrom: endYmd, dateTo: endYmd };
  }
  const offsetDays = preset === '7d' ? 6 : 29;
  const startUtc = new Date(
    Date.UTC(
      Number(endParts.year),
      Number(endParts.month) - 1,
      Number(endParts.day) - offsetDays,
    ),
  );
  const startYmd = startUtc.toISOString().slice(0, 10);
  return { dateFrom: startYmd, dateTo: endYmd };
}

export function parsePositiveIntegerInput(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
}

export function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() + 1 === m &&
    date.getUTCDate() === d
  );
}

function parseYmdParts(ymd: string): {
  year: number;
  monthIndex: number;
  day: number;
} | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return null;
  return { year: y, monthIndex: m - 1, day: d };
}

export function formatCalendarDate(ymd: string): string {
  const parts = parseYmdParts(ymd);
  if (!parts) return ymd || '—';
  return `${parts.day} ${SHORT_MONTHS_ID[parts.monthIndex] ?? ''} ${parts.year}`;
}

export function formatHarvestAverage(
  fishCount: number,
  weightKg: number,
): string | null {
  if (fishCount <= 0 || weightKg <= 0) return null;
  const fishPerKg = fishCount / weightKg;
  return `~${fishPerKg.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ekor/kg`;
}

export function buildHarvestRestockNote(harvest: {
  harvestDate: string;
  pondLocation: string;
}): string {
  const dateLabel = formatCalendarDate(harvest.harvestDate);
  const pond = harvest.pondLocation.trim();
  const note = pond
    ? `Hasil sortir panen ${pond} — ${dateLabel}`
    : `Hasil sortir panen — ${dateLabel}`;
  return note.slice(0, 500);
}

export function formatDateRangeLabel(
  dateFrom?: string,
  dateTo?: string,
): string {
  const start = dateFrom ? parseYmdParts(dateFrom) : null;
  const end = dateTo ? parseYmdParts(dateTo) : null;
  if (!start && !end) return 'Semua Tanggal';
  const formatSingle = (p: NonNullable<ReturnType<typeof parseYmdParts>>) =>
    `${p.day} ${SHORT_MONTHS_ID[p.monthIndex] ?? ''} ${p.year}`;
  if (start && !end) return `Mulai ${formatSingle(start)}`;
  if (!start && end) return `Sampai ${formatSingle(end)}`;
  if (!start || !end) return 'Semua Tanggal';
  if (
    start.year === end.year &&
    start.monthIndex === end.monthIndex &&
    start.day === end.day
  ) {
    return formatSingle(start);
  }
  if (start.year === end.year && start.monthIndex === end.monthIndex) {
    return `${start.day}–${end.day} ${SHORT_MONTHS_ID[end.monthIndex] ?? ''} ${end.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${SHORT_MONTHS_ID[start.monthIndex] ?? ''}–${end.day} ${SHORT_MONTHS_ID[end.monthIndex] ?? ''} ${end.year}`;
  }
  return `${formatSingle(start)}–${formatSingle(end)}`;
}

export type TransactionPickupMethod = 'pickup_at_store' | 'cod' | 'deliver';

export const PICKUP_METHOD_LABELS: Record<TransactionPickupMethod, string> = {
  pickup_at_store: 'Ambil di Toko',
  cod: 'COD',
  deliver: 'Diantar',
};

export const PICKUP_METHOD_OPTIONS: {
  value: TransactionPickupMethod;
  label: string;
}[] = [
  { value: 'pickup_at_store', label: 'Ambil di Toko' },
  { value: 'cod', label: 'COD' },
  { value: 'deliver', label: 'Diantar' },
];

export function calculateCashInflowIdr(
  weightHundredths: number,
  pricePerKgIdr: number,
): number | null {
  if (
    !Number.isSafeInteger(weightHundredths) ||
    weightHundredths <= 0 ||
    !Number.isSafeInteger(pricePerKgIdr) ||
    pricePerKgIdr <= 0
  ) {
    return null;
  }
  const rounded =
    (BigInt(weightHundredths) * BigInt(pricePerKgIdr) + 50n) / 100n;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(rounded);
}

export function formatJakartaTimeWib(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const { hour, minute } = getJakartaParts(date);
  return `${hour}.${minute} WIB`;
}

export function buildWhatsappTransactionReceipt(tx: {
  transactionDate: string;
  createdAt: string;
  buyerName: string;
  fishCount: number;
  weightKg: number;
  pricePerKgIdr: number;
  pickupMethod: TransactionPickupMethod;
  cashInflowIdr: number;
}): string {
  const dateLabel = formatCalendarDate(tx.transactionDate);
  const createdDate = new Date(tx.createdAt);
  const sameJakartaDate =
    !Number.isNaN(createdDate.getTime()) &&
    getTodayJakartaYmd(createdDate) === tx.transactionDate;
  const timeLabel = sameJakartaDate ? formatJakartaTimeWib(tx.createdAt) : '—';
  const headerDate =
    timeLabel !== '—' ? `${dateLabel} • ${timeLabel}` : dateLabel;
  const buyer = tx.buyerName.trim();

  return [
    '*STRUK PEMBELIAN — USAHA GURAME*',
    '',
    headerDate,
    ...(buyer ? [`Pembeli: ${buyer}`] : []),
    `Jumlah: ${tx.fishCount.toLocaleString('id-ID')} ekor`,
    `Berat: ${formatKg(tx.weightKg)} kg`,
    `Harga: ${formatRupiah(tx.pricePerKgIdr)}/kg`,
    `Pengambilan: ${PICKUP_METHOD_LABELS[tx.pickupMethod]}`,
    '',
    `*Total Bayar: ${formatRupiah(tx.cashInflowIdr)}*`,
    '',
    'Terima kasih atas pembelian Anda.',
  ].join('\n');
}
