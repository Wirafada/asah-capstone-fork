import axios from 'axios';
import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { InventoryReason } from './inventory';
import type { PickupMethod, TransactionStatus } from './transaction';

export type ExportDataset = 'transactions' | 'harvests' | 'inventory-movements';

export interface ExportFilterParams {
  dateFrom?: string;
  dateTo?: string;
  pickupMethod?: PickupMethod;
  status?: TransactionStatus;
  pondLocation?: string;
  reason?: InventoryReason;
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
  return match?.[1]?.trim() || fallback;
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
      ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
      ...(params.dateTo ? { dateTo: params.dateTo } : {}),
      ...(params.pickupMethod ? { pickupMethod: params.pickupMethod } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.pondLocation ? { pondLocation: params.pondLocation } : {}),
      ...(params.reason ? { reason: params.reason } : {}),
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
