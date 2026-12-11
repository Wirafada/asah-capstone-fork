import { createContext, useContext } from 'react';
import type { AdminProduct } from '@/api/product';

export interface DashboardPeriodFilter {
  tanggal_mulai: string;
  tanggal_akhir: string;
}

export interface AdminProductContextValue {
  product: AdminProduct | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  setProduct: (product: AdminProduct) => void;
  dashboardPeriod: DashboardPeriodFilter | null;
  setDashboardPeriod: (period: DashboardPeriodFilter | null) => void;
}

export const AdminProductContext =
  createContext<AdminProductContextValue | null>(null);

export function useAdminProduct(): AdminProductContextValue {
  const ctx = useContext(AdminProductContext);
  if (!ctx) {
    throw new Error('useAdminProduct harus dipanggil di dalam AdminLayout.');
  }
  return ctx;
}
