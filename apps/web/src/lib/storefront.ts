import {
  formatKg,
  hasMoreThanTwoDecimals,
  numberToHundredths,
  parseDecimalToHundredths,
} from './format';

export type StorefrontPickupMethod = 'pickup_at_store' | 'cod' | 'deliver';

export interface StorefrontPickupOption {
  value: StorefrontPickupMethod;
  label: string;
  messageLabel: string;
  description: string;
}

const PICKUP_AT_STORE_OPTION: StorefrontPickupOption = {
  value: 'pickup_at_store',
  label: 'Ambil di Tempat',
  messageLabel: 'Ambil di Tempat',
  description: 'Datang langsung ke lokasi usaha sesuai jam operasional.',
};

export const STOREFRONT_PICKUP_OPTIONS: StorefrontPickupOption[] = [
  PICKUP_AT_STORE_OPTION,
  {
    value: 'cod',
    label: 'COD (Bayar saat Terima)',
    messageLabel: 'COD (Bayar di Tempat)',
    description: 'Pesanan diantar, lalu dibayar tunai saat Anda terima.',
  },
  {
    value: 'deliver',
    label: 'Diantar / Kurir',
    messageLabel: 'Diantar / Kurir',
    description:
      'Dikirim ke alamat Anda. Detail pengiriman dibahas bersama admin lewat WhatsApp.',
  },
];

export function getStorefrontPickupOption(
  value: StorefrontPickupMethod,
): StorefrontPickupOption {
  return (
    STOREFRONT_PICKUP_OPTIONS.find((option) => option.value === value) ??
    PICKUP_AT_STORE_OPTION
  );
}

export const QUICK_PICK_KG = [1, 2, 5, 10] as const;

export const MAX_ORDER_KG = 9999.99;

export const MAX_CUSTOMER_NAME_LENGTH = 60;

export interface OrderWeightEvaluation {
  hundredths: number | null;
  error: string | null;
}

export function evaluateOrderWeight(
  raw: string,
  minOrderKg: number,
): OrderWeightEvaluation {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { hundredths: null, error: 'Masukkan berat pesanan dalam kg.' };
  }

  if (hasMoreThanTwoDecimals(trimmed)) {
    return {
      hundredths: null,
      error: 'Gunakan maksimal 2 angka di belakang koma.',
    };
  }

  const hundredths = parseDecimalToHundredths(trimmed);
  if (!Number.isSafeInteger(hundredths) || hundredths <= 0) {
    return {
      hundredths: null,
      error: 'Masukkan berat yang valid, misalnya 2 atau 2,5.',
    };
  }

  const minHundredths = Math.max(1, numberToHundredths(minOrderKg));
  if (hundredths < minHundredths) {
    return {
      hundredths: null,
      error: `Minimal pemesanan ${formatKg(minOrderKg)} kg.`,
    };
  }

  if (hundredths > numberToHundredths(MAX_ORDER_KG)) {
    return {
      hundredths: null,
      error: `Untuk pesanan di atas ${formatKg(MAX_ORDER_KG)} kg, silakan hubungi admin langsung.`,
    };
  }

  return { hundredths, error: null };
}

export function formatWeightInput(weightKg: number): string {
  const hundredths = numberToHundredths(weightKg);
  if (!Number.isFinite(hundredths) || hundredths <= 0) return '';
  if (hundredths % 100 === 0) return String(hundredths / 100);
  return (hundredths / 100).toFixed(2).replace(/0$/, '').replace('.', ',');
}

export function getDefaultOrderWeightInput(minOrderKg: number): string {
  const minHundredths = numberToHundredths(minOrderKg);
  const firstChip = QUICK_PICK_KG.find((kg) => kg * 100 >= minHundredths);
  return formatWeightInput(firstChip ?? minOrderKg);
}
