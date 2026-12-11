import { apiClient } from './client';
import { describeApiError, type ApiFailure } from './error';

export type { ApiFailure };

export type SumberData = 'sintetis' | 'asli' | 'sistem';

export interface PublicProduct {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: number;
  minimal_pemesanan_kg: number;
  saldo_kg: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
  tanggal_update: string;
  sumber_data: SumberData;
  ref_sumber: string;
}

export interface AdminProduct extends PublicProduct {
  id: string;
  slug: string;
  saldo_ekor: number;
  batas_stok_menipis_kg: number;
  aktif: boolean;
  diperbarui_pada: string;
}

export interface UpdateProductPayload {
  nama_produk: string;
  deskripsi: string;
  harga_per_kg_rp: number;
  rata_ikan_per_kg: number;
  minimal_pemesanan_kg: number;
  batas_stok_menipis_kg: number;
  url_foto: string | null;
  nomor_whatsapp: string;
  alamat: string;
  jam_operasional: string;
}

export function describeProductError(error: unknown): ApiFailure {
  return describeApiError(error);
}

export async function fetchPublicProduct(
  signal?: AbortSignal,
): Promise<PublicProduct> {
  const response = await apiClient.get<{ data: { produk: PublicProduct } }>(
    '/product',
    signal ? { signal } : undefined,
  );
  return response.data.data.produk;
}

export async function fetchAdminProduct(
  signal?: AbortSignal,
): Promise<AdminProduct> {
  const response = await apiClient.get<{ data: { produk: AdminProduct } }>(
    '/admin/product',
    signal ? { signal } : undefined,
  );
  return response.data.data.produk;
}

export async function updateAdminProduct(
  payload: UpdateProductPayload,
): Promise<{ produk: AdminProduct; message: string }> {
  const response = await apiClient.put<{
    data: { produk: AdminProduct; message: string };
  }>('/admin/product', payload);
  return response.data.data;
}
