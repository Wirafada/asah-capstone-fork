import axios from 'axios';
import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { InventoryReason } from './inventory';
import type { SumberData } from './product';
import type { PickupMethod, TransactionStatus } from './transaction';

export type ExportDataset = 'transactions' | 'harvests' | 'inventory-movements';

export interface ExportFilterParams {
  tanggal_mulai?: string;
  tanggal_akhir?: string;
  metode_pengambilan?: PickupMethod;
  status?: TransactionStatus;
  kolam?: string;
  jenis?: InventoryReason;
  sumber_data?: SumberData;
}

const DEFAULT_FILENAMES: Record<ExportDataset, string> = {
  transactions: 'transaksi.csv',
  harvests: 'panen.csv',
  'inventory-movements': 'mutasi-stok.csv',
};

function extractFilename(
  contentDisposition: string | undefined,
  fallback: string,
): string {
  if (!contentDisposition) return fallback;
  const match = /filename="?([^";\r\n]+)"?/i.exec(contentDisposition);
  const raw = match?.[1]?.trim();
  if (!raw) return fallback;
  const sanitized = raw
    .replace(/^.*[/\\]/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return sanitized && sanitized !== '.' && sanitized !== '..'
    ? sanitized
    : fallback;
}

export async function describeExportError(error: unknown): Promise<ApiFailure> {
  if (
    axios.isAxiosError(error) &&
    error.response?.data instanceof Blob &&
    error.response.data.type.includes('json')
  ) {
    try {
      const text = await error.response.data.text();
      const parsed = JSON.parse(text) as {
        error?: { code?: unknown; message?: unknown };
      };
      if (typeof parsed.error?.message === 'string') {
        return {
          code:
            typeof parsed.error.code === 'string'
              ? parsed.error.code
              : error.response.status === 429
                ? 'RATE_LIMITED'
                : null,
          message: parsed.error.message,
          fields: {},
        };
      }
    } catch {
      // Fall through to standard error formatting.
    }
  }
  return describeApiError(error);
}

export async function downloadCsvExport(
  dataset: ExportDataset,
  params: ExportFilterParams = {},
): Promise<string> {
  const response = await apiClient.get<Blob>(`/admin/exports/${dataset}.csv`, {
    params: {
      ...(params.tanggal_mulai ? { tanggal_mulai: params.tanggal_mulai } : {}),
      ...(params.tanggal_akhir ? { tanggal_akhir: params.tanggal_akhir } : {}),
      ...(params.metode_pengambilan
        ? { metode_pengambilan: params.metode_pengambilan }
        : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.kolam ? { kolam: params.kolam } : {}),
      ...(params.jenis ? { jenis: params.jenis } : {}),
      ...(params.sumber_data ? { sumber_data: params.sumber_data } : {}),
    },
    responseType: 'blob',
    timeout: 60_000,
  });

  const filename = extractFilename(
    response.headers['content-disposition'] as string | undefined,
    DEFAULT_FILENAMES[dataset],
  );

  const blob =
    response.data instanceof Blob
      ? response.data
      : new Blob([response.data], { type: 'text/csv;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }

  return filename;
}
