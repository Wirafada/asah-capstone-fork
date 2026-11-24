export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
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
}): string {
  const weightFormatted = params.weightKg.toFixed(2);
  const fishEstimate = formatFishRange(params.weightKg, params.avgFishPerKg);
  const totalEstimate = formatRupiah(
    Math.round(params.weightKg * params.pricePerKgIdr),
  );
  const pricePerKg = formatRupiah(params.pricePerKgIdr);
  const pickup = params.pickupLabel ?? 'COD (Bayar di Tempat)';
  const customer = params.customerName ?? 'Budi';

  return [
    `Halo Admin, saya ingin memesan *${params.productName}*.`,
    '',
    `• Berat pesanan: ${weightFormatted} kg (estimasi ${fishEstimate})`,
    `• Estimasi harga: ${totalEstimate} (${pricePerKg}/kg)`,
    `• Metode pengambilan: ${pickup}`,
    `• Nama pemesan: ${customer}`,
    '',
    'Mohon info ketersediaan dan total akhirnya setelah ditimbang ya. Terima kasih!',
  ].join('\n');
}

export function buildWhatsappUrl(phone: string, message: string): string {
  const normalized = normalizeWhatsappInput(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
