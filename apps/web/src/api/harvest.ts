import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';

export interface HarvestRecord {
  id: string;
  harvestDate: string;
  fishCount: number;
  weightKg: number;
  pondLocation: string;
  notes: string;
  createdBy: string;
  createdByName: string;
  updatedBy: string;
  updatedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface HarvestSummary {
  totalHarvestedWeightKg: number;
  totalHarvestedFishCount: number;
}

export interface HarvestPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface HarvestPayload {
  harvestDate: string;
  fishCount: number;
  weightKg: number;
  pondLocation: string;
  notes: string;
}

export interface ListHarvestsParams {
  dateFrom?: string;
  dateTo?: string;
  pondLocation?: string;
  page?: number;
  limit?: number;
}

export interface ListHarvestsResult {
  harvests: HarvestRecord[];
  summary: HarvestSummary;
  pagination: HarvestPagination;
}

export interface SaveHarvestResult {
  harvest: HarvestRecord;
  message: string;
}

export interface DeleteHarvestResult {
  deletedId: string;
  message: string;
}

export type HarvestApiFailure = ApiFailure;

export const describeHarvestError = describeApiError;

export async function fetchHarvests(
  params: ListHarvestsParams = {},
  signal?: AbortSignal,
): Promise<ListHarvestsResult> {
  const response = await apiClient.get<{ data: ListHarvestsResult }>(
    '/admin/harvests',
    {
      params: {
        ...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
        ...(params.dateTo ? { dateTo: params.dateTo } : {}),
        ...(params.pondLocation?.trim()
          ? { pondLocation: params.pondLocation.trim() }
          : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
      ...(signal ? { signal } : {}),
    },
  );
  return response.data.data;
}

export async function createHarvest(
  payload: HarvestPayload,
): Promise<SaveHarvestResult> {
  const response = await apiClient.post<{ data: SaveHarvestResult }>(
    '/admin/harvests',
    payload,
  );
  return response.data.data;
}

export async function updateHarvest(
  id: string,
  payload: HarvestPayload,
): Promise<SaveHarvestResult> {
  const response = await apiClient.put<{ data: SaveHarvestResult }>(
    `/admin/harvests/${id}`,
    payload,
  );
  return response.data.data;
}

export async function deleteHarvest(id: string): Promise<DeleteHarvestResult> {
  const response = await apiClient.delete<{ data: DeleteHarvestResult }>(
    `/admin/harvests/${id}`,
  );
  return response.data.data;
}
