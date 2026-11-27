import axios from 'axios';
import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';
import type { InventoryMovement } from './inventory';
import type { AdminProduct } from './product';

export type PickupMethod = 'pickup_at_store' | 'cod' | 'deliver';
export type TransactionStatus = 'completed' | 'voided';

export interface TransactionRecord {
  id: string;
  productId: string;
  transactionDate: string;
  fishCount: number;
  weightKg: number;
  pricePerKgIdr: number;
  cashInflowIdr: number;
  pickupMethod: PickupMethod;
  buyerName: string;
  notes: string;
  status: TransactionStatus;
  voidReason: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidedByName: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface TransactionSummary {
  completedCount: number;
  totalCashInflowIdr: number;
  totalSoldWeightKg: number;
  totalSoldFishCount: number;
}

export interface TransactionPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CreateTransactionPayload {
  transactionDate: string;
  fishCount: number;
  weightKg: number;
  pricePerKgIdr: number;
  pickupMethod: PickupMethod;
  buyerName: string;
  notes: string;
}

export interface VoidTransactionPayload {
  voidReason: string;
}

export interface SaveTransactionResult {
  transaction: TransactionRecord;
  product: AdminProduct;
  movement: InventoryMovement;
  message: string;
}

export interface ListTransactionsParams {
  dateFrom?: string;
  dateTo?: string;
  pickupMethod?: PickupMethod;
  status?: TransactionStatus;
  page?: number;
  limit?: number;
}

export interface ListTransactionsResult {
  transactions: TransactionRecord[];
  summary: TransactionSummary;
  pagination: TransactionPagination;
}

export interface TransactionApiFailure extends ApiFailure {
  availableWeightKg?: number;
  availableFishCount?: number;
}

export function describeTransactionError(
  error: unknown,
): TransactionApiFailure {
  const base = describeApiError(error);
  if (!axios.isAxiosError(error)) {
    return base;
  }
  const meta = error.response?.data?.error?.meta as
    { availableWeightKg?: unknown; availableFishCount?: unknown } | undefined;
  return {
    ...base,
    ...(typeof meta?.availableWeightKg === 'number' &&
    Number.isFinite(meta.availableWeightKg)
      ? { availableWeightKg: meta.availableWeightKg }
      : {}),
    ...(typeof meta?.availableFishCount === 'number' &&
    Number.isFinite(meta.availableFishCount)
      ? { availableFishCount: meta.availableFishCount }
      : {}),
  };
}

export async function fetchTransactions(
  params: ListTransactionsParams = {},
  signal?: AbortSignal,
): Promise<ListTransactionsResult> {
  const response = await apiClient.get<{ data: ListTransactionsResult }>(
    '/admin/transactions',
    {
      params: {
        ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
        ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        ...(params.pickupMethod ? { pickupMethod: params.pickupMethod } : {}),
        ...(params.status ? { status: params.status } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function createTransaction(
  payload: CreateTransactionPayload,
): Promise<SaveTransactionResult> {
  const response = await apiClient.post<{ data: SaveTransactionResult }>(
    '/admin/transactions',
    payload,
  );
  return response.data.data;
}

export async function voidTransaction(
  id: string,
  payload: VoidTransactionPayload,
): Promise<SaveTransactionResult> {
  const response = await apiClient.post<{ data: SaveTransactionResult }>(
    `/admin/transactions/${id}/void`,
    payload,
  );
  return response.data.data;
}
