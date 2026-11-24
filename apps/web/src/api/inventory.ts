import axios from 'axios';
import { apiClient } from './client';
import type { AdminProduct } from './product';

export type InventoryReason =
  'restock' | 'mortality' | 'correction' | 'sale' | 'void_reversal';

export type ManualMovementReason = 'restock' | 'mortality' | 'correction';

export interface InventoryMovement {
  id: string;
  productId: string;
  transactionId: string | null;
  reason: InventoryReason;
  deltaWeightKg: number;
  deltaFishCount: number;
  balanceWeightKg: number;
  balanceFishCount: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface MovementPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type RecordMovementPayload =
  | {
      reason: 'restock';
      weightKg: number;
      fishCount: number;
      notes: string;
    }
  | {
      reason: 'mortality';
      weightKg: number;
      fishCount: number;
      notes: string;
    }
  | {
      reason: 'correction';
      deltaWeightKg: number;
      deltaFishCount: number;
      notes: string;
    };

export interface ListMovementsParams {
  reason?: InventoryReason;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}

export interface RecordMovementResult {
  product: AdminProduct;
  movement: InventoryMovement;
  message: string;
}

export interface ListMovementsResult {
  movements: InventoryMovement[];
  pagination: MovementPagination;
}

export interface InventoryApiFailure {
  code: string | null;
  message: string;
  fields: Record<string, string>;
}

export function describeInventoryError(error: unknown): InventoryApiFailure {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!status) {
      return {
        code: null,
        message:
          'Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.',
        fields: {},
      };
    }

    const failure = error.response?.data?.error;
    const fields: Record<string, string> = {};
    if (Array.isArray(failure?.details)) {
      for (const detail of failure.details) {
        if (
          typeof detail.path === 'string' &&
          typeof detail.message === 'string'
        ) {
          fields[detail.path.replace(/^(body|query)\./, '')] = detail.message;
        }
      }
    }

    const bodyError = fields.body;
    if (bodyError) {
      delete fields.body;
    }

    return {
      code: typeof failure?.code === 'string' ? failure.code : null,
      message:
        bodyError ??
        (typeof failure?.message === 'string'
          ? failure.message
          : 'Permintaan tidak berhasil. Silakan coba lagi.'),
      fields,
    };
  }

  return {
    code: null,
    message: 'Permintaan tidak berhasil. Silakan coba lagi.',
    fields: {},
  };
}

export async function fetchInventoryMovements(
  params: ListMovementsParams = {},
  signal?: AbortSignal,
): Promise<ListMovementsResult> {
  const response = await apiClient.get<{ data: ListMovementsResult }>(
    '/admin/inventory/movements',
    {
      params: {
        ...(params.reason ? { reason: params.reason } : {}),
        ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
        ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function recordInventoryMovement(
  payload: RecordMovementPayload,
): Promise<RecordMovementResult> {
  const response = await apiClient.post<{ data: RecordMovementResult }>(
    '/admin/inventory/movements',
    payload,
  );
  return response.data.data;
}
