import { HttpError } from '../middleware/error-handler.js';
import {
  formatJakartaIsoTimestamp,
  MAX_UNPAGINATED_ROWS,
} from '../validation/common.js';

export function parseSafeWhole(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error('Nilai agregat melebihi batas bilangan bulat aman.');
  }
  return parsed;
}

export function normalizeJakartaTimestamp(value: Date | string): string {
  if (typeof value === 'string' && value.endsWith('+07:00')) {
    return value;
  }
  return formatJakartaIsoTimestamp(value) ?? '';
}

export function normalizeNullableJakartaTimestamp(
  value: Date | string | null,
): string | null {
  if (value === null) return null;
  if (typeof value === 'string' && value.endsWith('+07:00')) {
    return value;
  }
  return formatJakartaIsoTimestamp(value);
}

export function assertUnpaginatedLimit(semua: boolean, total: number): void {
  if (semua && total > MAX_UNPAGINATED_ROWS) {
    throw new HttpError(
      400,
      'TOO_MANY_ROWS',
      `Jumlah data (${total}) melebihi batas maksimum untuk mode semua=true (${MAX_UNPAGINATED_ROWS} baris). Gunakan paginasi atau ekspor CSV.`,
    );
  }
}

export function computePaginationBounds(
  total: number,
  query: { halaman: number; batas: number; semua: boolean },
): {
  totalHalaman: number;
  halamanEfektif: number;
  limit: number;
  offset: number;
} {
  if (query.semua) {
    return {
      totalHalaman: 1,
      halamanEfektif: 1,
      limit: MAX_UNPAGINATED_ROWS,
      offset: 0,
    };
  }
  const totalHalaman = Math.max(1, Math.ceil(total / query.batas));
  const halamanEfektif = Math.min(query.halaman, totalHalaman);
  return {
    totalHalaman,
    halamanEfektif,
    limit: query.batas,
    offset: (halamanEfektif - 1) * query.batas,
  };
}
