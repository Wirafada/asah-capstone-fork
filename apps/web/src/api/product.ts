import axios from 'axios';
import { apiClient } from './client';

export interface PublicProduct {
  name: string;
  description: string;
  pricePerKgIdr: number;
  avgFishPerKg: number;
  minOrderKg: number;
  availableWeightKg: number;
  imageUrl: string | null;
  whatsappNumber: string;
  storeAddress: string;
  operatingHours: string;
}

export interface AdminProduct extends PublicProduct {
  id: string;
  slug: string;
  availableFishCount: number;
  lowStockThresholdKg: number;
  isActive: boolean;
  updatedAt: string;
}

export interface UpdateProductPayload {
  name: string;
  description: string;
  pricePerKgIdr: number;
  avgFishPerKg: number;
  minOrderKg: number;
  lowStockThresholdKg: number;
  imageUrl: string | null;
  whatsappNumber: string;
  storeAddress: string;
  operatingHours: string;
}

export interface ApiFailure {
  message: string;
  fields: Record<string, string>;
}

export function describeProductError(error: unknown): ApiFailure {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!status) {
      return {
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
          fields[detail.path.replace(/^body\./, '')] = detail.message;
        }
      }
    }
    return {
      message:
        typeof failure?.message === 'string'
          ? failure.message
          : 'Permintaan tidak berhasil. Silakan coba lagi.',
      fields,
    };
  }
  return {
    message: 'Permintaan tidak berhasil. Silakan coba lagi.',
    fields: {},
  };
}

export async function fetchPublicProduct(
  signal?: AbortSignal,
): Promise<PublicProduct> {
  const response = await apiClient.get<{ data: { product: PublicProduct } }>(
    '/product',
    signal ? { signal } : undefined,
  );
  return response.data.data.product;
}

export async function fetchAdminProduct(
  signal?: AbortSignal,
): Promise<AdminProduct> {
  const response = await apiClient.get<{ data: { product: AdminProduct } }>(
    '/admin/product',
    signal ? { signal } : undefined,
  );
  return response.data.data.product;
}

export async function updateAdminProduct(
  payload: UpdateProductPayload,
): Promise<{ product: AdminProduct; message: string }> {
  const response = await apiClient.put<{
    data: { product: AdminProduct; message: string };
  }>('/admin/product', payload);
  return response.data.data;
}
