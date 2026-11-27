import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import {
  fetchDashboardSummary,
  type DashboardSummary,
} from '../src/api/dashboard';
import { downloadCsvExport } from '../src/api/exports';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import App from '../src/app';

const session = vi.hoisted(
  () =>
    ({
      status: 'authenticated',
      user: {
        id: 'admin-1',
        name: 'Fathir',
        email: 'admin@example.test',
        role: 'admin',
      },
      notice: null,
    }) as SessionSnapshot,
);

const sampleProduct: AdminProduct = {
  id: 'prod-1',
  slug: 'gurame-segar',
  name: 'Ikan Gurame Segar',
  description: 'Gurame sehat dari kolam sendiri.',
  pricePerKgIdr: 45000,
  avgFishPerKg: 2.5,
  minOrderKg: 1,
  lowStockThresholdKg: 10,
  availableWeightKg: 26.9,
  availableFishCount: 73,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
  isActive: true,
  updatedAt: '2026-11-24T12:00:00.000Z',
};

const sampleSummary: DashboardSummary = {
  period: {
    dateFrom: '2026-11-18',
    dateTo: '2026-11-24',
    seriesGranularity: 'day',
  },
  stockSnapshot: {
    availableWeightKg: 26.9,
    availableFishCount: 73,
    lowStockThresholdKg: 10,
    isLowStock: false,
    currentPricePerKgIdr: 45000,
  },
  sales: {
    completedCount: 38,
    totalCashInflowIdr: 4860000,
    totalSoldWeightKg: 108,
    totalSoldFishCount: 274,
    avgRealizedPricePerKgIdr: 45000,
    pickupBreakdown: [
      {
        pickupMethod: 'pickup_at_store',
        count: 20,
        percentage: 52,
        weightKg: 56,
        cashInflowIdr: 2520000,
      },
      {
        pickupMethod: 'cod',
        count: 12,
        percentage: 31,
        weightKg: 34,
        cashInflowIdr: 1530000,
      },
      {
        pickupMethod: 'deliver',
        count: 6,
        percentage: 17,
        weightKg: 18,
        cashInflowIdr: 810000,
      },
    ],
    cashInflowSeries: [
      {
        key: '2026-11-18',
        label: '18 Nov 2026',
        shortLabel: '18 Nov',
        compactLabel: '18',
        dateFrom: '2026-11-18',
        dateTo: '2026-11-18',
        cashInflowIdr: 540000,
        transactionCount: 4,
      },
      {
        key: '2026-11-24',
        label: '24 Nov 2026',
        shortLabel: '24 Nov',
        compactLabel: '24',
        dateFrom: '2026-11-24',
        dateTo: '2026-11-24',
        cashInflowIdr: 855000,
        transactionCount: 7,
      },
    ],
  },
  mortality: {
    eventCount: 2,
    mortalityWeightKg: 4.2,
    mortalityFishCount: 11,
    estimatedMortalityLossIdr: 189000,
  },
  harvestVsRestock: {
    harvestedWeightKg: 165,
    harvestedFishCount: 420,
    restockedWeightKg: 124.5,
    restockedFishCount: 310,
  },
};

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/dashboard', async (original) => ({
  ...(await original<typeof import('../src/api/dashboard')>()),
  fetchDashboardSummary: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function openDashboard() {
  window.history.replaceState(null, '', '/dashboard');
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  session.status = 'authenticated';
  vi.mocked(fetchAdminProduct).mockResolvedValue(sampleProduct);
  vi.mocked(fetchDashboardSummary).mockResolvedValue(sampleSummary);
  vi.mocked(downloadCsvExport).mockResolvedValue('transaksi.csv');
});

describe('DashboardPage (Phase 7 KPI & CSV hub)', () => {
  it('renders KPI cards, charts, pickup breakdown, harvest comparison, and quick actions', async () => {
    openDashboard();

    expect(
      await screen.findByRole('heading', { name: 'Ringkasan usaha' }),
    ).toBeInTheDocument();

    expect(await screen.findByText('Total Kas Masuk')).toBeInTheDocument();
    expect(screen.getAllByText('Rp 4.860.000')).toHaveLength(2);
    expect(screen.getByText('38 transaksi selesai')).toBeInTheDocument();
    expect(screen.getByText('108,00 kg')).toBeInTheDocument();
    expect(
      screen.getByText('274 ekor • rata-rata Rp 45.000/kg'),
    ).toBeInTheDocument();
    expect(screen.getByText('4,20 kg • 11 ekor')).toBeInTheDocument();
    expect(
      screen.getByText('Estimasi potensi hilang: Rp 189.000'),
    ).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { name: 'Tren Kas Masuk Harian (Rp)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: '18 Nov 2026: Rp 540.000 (4 transaksi)',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', {
        name: '18 Nov 2026: Rp 540.000 (4 transaksi)',
      }),
    );
    expect(
      screen.getByText('18 Nov 2026: Rp 540.000 (4 transaksi)'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: /Ambil di Toko: 52%/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('165,00 kg')).toBeInTheDocument();
    expect(screen.getByText('124,50 kg')).toBeInTheDocument();

    expect(
      screen.getByRole('link', { name: /Catat Transaksi/i }),
    ).toHaveAttribute('href', '/dashboard/transactions?action=create');
    expect(
      screen.getByRole('link', { name: /Tambah Stok Jual/i }),
    ).toHaveAttribute('href', '/dashboard/inventory?action=restock');
    expect(screen.getByRole('link', { name: /Catat Panen/i })).toHaveAttribute(
      'href',
      '/dashboard/harvests?action=create',
    );
    expect(
      screen.getByRole('link', { name: /Catat Ikan Mati/i }),
    ).toHaveAttribute('href', '/dashboard/inventory?action=mortality');
  });

  it('switches period presets, validates custom dates, and updates chart granularity heading', async () => {
    vi.mocked(fetchDashboardSummary)
      .mockResolvedValueOnce(sampleSummary)
      .mockResolvedValueOnce({
        ...sampleSummary,
        period: {
          dateFrom: '2026-10-26',
          dateTo: '2026-11-24',
          seriesGranularity: 'week',
        },
      })
      .mockResolvedValue({
        ...sampleSummary,
        period: {
          dateFrom: '2026-07-01',
          dateTo: '2026-11-24',
          seriesGranularity: 'month',
        },
      });

    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('Total Kas Masuk');

    await user.click(screen.getByRole('button', { name: '30 Hari' }));
    expect(
      await screen.findByRole('heading', {
        name: 'Tren Kas Masuk Mingguan (Rp)',
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Kustom' }));
    const fromInput = screen.getByLabelText('Dari Tanggal');
    const toInput = screen.getByLabelText('Sampai Tanggal');

    await user.clear(fromInput);
    await user.type(fromInput, '2026-11-25');
    await user.clear(toInput);
    await user.type(toInput, '2026-11-20');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Tanggal mulai tidak boleh melebihi tanggal akhir.'),
    ).toBeInTheDocument();

    await user.clear(fromInput);
    await user.type(fromInput, '2026-07-01');
    await user.clear(toInput);
    await user.type(toInput, '2026-11-24');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));

    expect(
      await screen.findByRole('heading', {
        name: 'Tren Kas Masuk Bulanan (Rp)',
      }),
    ).toBeInTheDocument();
    expect(fetchDashboardSummary).toHaveBeenLastCalledWith(
      { dateFrom: '2026-07-01', dateTo: '2026-11-24' },
      expect.any(AbortSignal),
    );
  });

  it('shows low-stock alert, disables mortality action at 0 stock, and retries failed summary fetch', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...sampleProduct,
      availableWeightKg: 0,
      availableFishCount: 0,
    });
    vi.mocked(fetchDashboardSummary)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        ...sampleSummary,
        stockSnapshot: {
          availableWeightKg: 0,
          availableFishCount: 0,
          lowStockThresholdKg: 10,
          isLowStock: true,
          currentPricePerKgIdr: 45000,
        },
      });

    openDashboard();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText(/Stok siap jual menipis/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Catat Ikan Mati/i }),
    ).toBeDisabled();
  });

  it('keeps resolved period subtitle aligned when a preset switch fails', async () => {
    vi.mocked(fetchDashboardSummary)
      .mockResolvedValueOnce(sampleSummary)
      .mockRejectedValueOnce(new Error('Network down'));

    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('7 hari terakhir');
    await user.click(screen.getByRole('button', { name: '30 Hari' }));

    expect(
      await screen.findByRole('button', { name: 'Muat ulang' }),
    ).toBeInTheDocument();
    expect(screen.getByText('7 hari terakhir')).toBeInTheDocument();
    expect(screen.queryByText('30 hari terakhir')).not.toBeInTheDocument();
  });

  it('downloads CSV reports from desktop Unduh CSV menu and mobile Aksi Cepat sheet with active period filter', async () => {
    openDashboard();
    const user = userEvent.setup();

    await screen.findByText('Total Kas Masuk');

    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));

    const popover = screen.getByLabelText('Pilih laporan CSV');
    await user.click(
      within(popover).getByRole('button', { name: 'Transaksi.csv' }),
    );

    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('transactions', {
        dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        dateTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );

    // Also verify mobile ActionSheet CSV section closes on success
    await user.click(screen.getByRole('button', { name: /Aksi Cepat/i }));
    const sheet = screen.getByRole('dialog');
    await user.click(within(sheet).getByRole('button', { name: 'Panen.csv' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('harvests', {
        dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        dateTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });
});
