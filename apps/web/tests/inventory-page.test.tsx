import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import {
  fetchInventoryMovements,
  recordInventoryMovement,
  type InventoryMovement,
} from '../src/api/inventory';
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

const initialProduct: AdminProduct = {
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

const sampleMovements: InventoryMovement[] = [
  {
    id: 'mov-1',
    productId: 'prod-1',
    transactionId: null,
    reason: 'restock',
    deltaWeightKg: 30,
    deltaFishCount: 80,
    balanceWeightKg: 30,
    balanceFishCount: 80,
    notes: 'Sortir Kolam A1',
    createdBy: 'admin-1',
    createdByName: 'Fathir',
    createdAt: '2026-11-24T00:30:00.000Z',
  },
  {
    id: 'mov-2',
    productId: 'prod-1',
    transactionId: null,
    reason: 'mortality',
    deltaWeightKg: -0.5,
    deltaFishCount: -2,
    balanceWeightKg: 29.5,
    balanceFishCount: 78,
    notes: 'Kolam jual',
    createdBy: 'admin-1',
    createdByName: 'Fathir',
    createdAt: '2026-11-24T01:40:00.000Z',
  },
];

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  fetchInventoryMovements: vi.fn(),
  recordInventoryMovement: vi.fn(),
}));

function openInventoryPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/inventory${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchInventoryMovements).mockResolvedValue({
    movements: sampleMovements,
    pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
  });
});

describe('InventoryPage', () => {
  it('renders hero summary cards, movement ledger, and legend badges', async () => {
    openInventoryPage();

    expect(
      await screen.findByRole('heading', { name: 'Stok siap jual' }),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Stok siap jual 26,90 kg • 73 ekor'),
    ).toBeInTheDocument();
    expect(screen.getByText('26,90 kg')).toBeInTheDocument();
    expect(screen.getByText('73 ekor')).toBeInTheDocument();
    expect(screen.getByText('0,37 kg/ekor')).toBeInTheDocument();
    expect(screen.getByText('~2,7 ekor/kg')).toBeInTheDocument();

    expect(await screen.findByText('Sortir Kolam A1')).toBeInTheDocument();
    expect(screen.getByText('Kolam jual')).toBeInTheDocument();

    const legend = screen.getByLabelText('Keterangan jenis mutasi');
    expect(within(legend).getByText('Masuk')).toBeInTheDocument();
    expect(within(legend).getByText('Terjual')).toBeInTheDocument();
    expect(within(legend).getByText('Kematian')).toBeInTheDocument();
    expect(within(legend).getByText('Koreksi')).toBeInTheDocument();
    expect(within(legend).getByText('Batal Transaksi')).toBeInTheDocument();
  });

  it('shows low-stock warning alert and zero-stock average fallback', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...initialProduct,
      availableWeightKg: 0,
      availableFishCount: 0,
    });
    vi.mocked(fetchInventoryMovements).mockResolvedValue({
      movements: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
    });

    openInventoryPage();

    expect(
      await screen.findByText(/Stok siap jual menipis/i),
    ).toBeInTheDocument();
    expect(screen.getByText('— kg/ekor')).toBeInTheDocument();
    expect(screen.getByText('Acuan produk: ~2,5 ekor/kg')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Catat Ikan Mati' }),
    ).toBeDisabled();
    expect(
      await screen.findByText('Belum ada riwayat mutasi stok'),
    ).toBeInTheDocument();
  });

  it('disables Catat Ikan Mati when only one stock unit is zero', async () => {
    vi.mocked(fetchAdminProduct).mockResolvedValue({
      ...initialProduct,
      availableWeightKg: 0,
      availableFishCount: 5,
    });
    openInventoryPage('?action=mortality');

    expect(
      await screen.findByRole('button', { name: 'Catat Ikan Mati' }),
    ).toBeDisabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('validates and submits Tambah Stok Jual, updating live header stock', async () => {
    vi.mocked(recordInventoryMovement).mockResolvedValue({
      product: {
        ...initialProduct,
        availableWeightKg: 39.4,
        availableFishCount: 103,
      },
      movement: {
        id: 'mov-3',
        productId: 'prod-1',
        transactionId: null,
        reason: 'restock',
        deltaWeightKg: 12.5,
        deltaFishCount: 30,
        balanceWeightKg: 39.4,
        balanceFishCount: 103,
        notes: 'Sortir pagi',
        createdBy: 'admin-1',
        createdByName: 'Fathir',
        createdAt: '2026-11-24T03:00:00.000Z',
      },
      message: 'Stok siap jual berhasil ditambahkan.',
    });

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Tambah Stok Jual' }),
    );
    const dialog = screen.getByRole('dialog');

    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Tambah Stok' }),
    );
    expect(
      within(dialog).getByText('Berat (kg) minimal 0,01 kg.'),
    ).toBeInTheDocument();
    expect(recordInventoryMovement).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Berat Masuk'), '12.50');
    await user.type(within(dialog).getByLabelText('Jumlah Ikan'), '30');
    await user.type(
      within(dialog).getByLabelText(/Catatan \/ Referensi/),
      'Sortir pagi',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Tambah Stok' }),
    );

    await waitFor(() => expect(recordInventoryMovement).toHaveBeenCalledOnce());
    expect(recordInventoryMovement).toHaveBeenCalledWith({
      reason: 'restock',
      weightKg: 12.5,
      fishCount: 30,
      notes: 'Sortir pagi',
    });
    expect(
      await screen.findByLabelText('Stok siap jual 39,40 kg • 103 ekor'),
    ).toBeInTheDocument();
  });

  it('estimates mortality weight and refreshes product on 409 conflict', async () => {
    vi.mocked(recordInventoryMovement).mockRejectedValueOnce(
      new AxiosError('Conflict', undefined, undefined, undefined, {
        status: 409,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          error: {
            code: 'INSUFFICIENT_INVENTORY',
            message:
              'Stok tidak mencukupi. Sisa stok saat ini: 26,90 kg (73 ekor).',
          },
        },
      }),
    );

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Catat Ikan Mati' }),
    );
    const dialog = screen.getByRole('dialog');

    await user.type(within(dialog).getByLabelText('Jumlah Ikan Mati'), '5');
    await user.click(
      within(dialog).getByRole('button', { name: /Estimasi dari acuan/i }),
    );
    expect(within(dialog).getByLabelText('Berat Ikan Mati')).toHaveValue(
      '2,00',
    );

    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Catatan Kematian' }),
    );
    expect(
      await within(dialog).findByText(
        'Stok tidak mencukupi. Sisa stok saat ini: 26,90 kg (73 ekor).',
      ),
    ).toBeInTheDocument();
    expect(fetchAdminProduct).toHaveBeenCalledTimes(2);
  });

  it('supports Target Stok Aktual, Penyesuaian (+/-), dot-to-comma conversion, and mandatory notes in Koreksi Stok', async () => {
    vi.mocked(recordInventoryMovement).mockResolvedValue({
      product: {
        ...initialProduct,
        availableWeightKg: 26.6,
        availableFishCount: 73,
      },
      movement: sampleMovements[0]!,
      message: 'Koreksi stok berhasil disimpan.',
    });

    openInventoryPage();
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Koreksi Stok' }),
    );
    const dialog = screen.getByRole('dialog');

    const targetWeight = within(dialog).getByLabelText(
      'Berat Aktual Timbangan',
    );
    expect(targetWeight).toHaveValue('26,90');
    await user.clear(targetWeight);
    await user.type(targetWeight, '26.60');
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    expect(targetWeight).toHaveValue('26,60');
    expect(
      within(dialog).getByText('Catatan koreksi wajib diisi.'),
    ).toBeInTheDocument();
    expect(recordInventoryMovement).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByLabelText('Catatan / Alasan Koreksi'),
      'Susut bobot',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    await waitFor(() => expect(recordInventoryMovement).toHaveBeenCalledOnce());
    expect(recordInventoryMovement).toHaveBeenCalledWith({
      reason: 'correction',
      deltaWeightKg: -0.3,
      deltaFishCount: 0,
      notes: 'Susut bobot',
    });

    await user.click(screen.getByRole('button', { name: 'Koreksi Stok' }));
    const deltaDialog = screen.getByRole('dialog');
    await user.click(
      within(deltaDialog).getByRole('button', { name: 'Penyesuaian (+/-)' }),
    );
    const deltaWeight = within(deltaDialog).getByLabelText(
      'Perubahan Berat (+/-)',
    );
    const deltaFish = within(deltaDialog).getByLabelText(
      'Perubahan Ikan (+/-)',
    );
    await user.clear(deltaWeight);
    await user.type(deltaWeight, '+1.25');
    await user.clear(deltaFish);
    await user.type(deltaFish, '3');
    await user.type(
      within(deltaDialog).getByLabelText('Catatan / Alasan Koreksi'),
      'Sortir ulang',
    );
    await user.click(
      within(deltaDialog).getByRole('button', { name: 'Simpan Koreksi Stok' }),
    );

    await waitFor(() =>
      expect(recordInventoryMovement).toHaveBeenCalledTimes(2),
    );
    expect(recordInventoryMovement).toHaveBeenLastCalledWith({
      reason: 'correction',
      deltaWeightKg: 1.25,
      deltaFishCount: 3,
      notes: 'Sortir ulang',
    });
  });

  it('filters ledger, validates custom date range, paginates, retries errors, and handles ?action=restock', async () => {
    vi.mocked(fetchInventoryMovements)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce({
        movements: sampleMovements,
        pagination: { page: 1, limit: 20, total: 25, totalPages: 2 },
      })
      .mockResolvedValue({
        movements: sampleMovements,
        pagination: { page: 2, limit: 20, total: 25, totalPages: 2 },
      });

    openInventoryPage('?action=restock');
    const user = userEvent.setup();

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Batal' }));

    await user.click(await screen.findByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText('Halaman 1 dari 2 (25 mutasi)'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.any(AbortSignal),
      ),
    );

    await user.selectOptions(
      screen.getByLabelText('Filter alasan mutasi'),
      'mortality',
    );
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ reason: 'mortality', page: 1 }),
        expect.any(AbortSignal),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Semua Tanggal' }));
    await user.type(screen.getByLabelText('Dari Tanggal'), '2026-11-25');
    await user.type(screen.getByLabelText('Sampai Tanggal'), '2026-11-20');
    await user.click(screen.getByRole('button', { name: 'Terapkan' }));
    expect(
      screen.getByText('Tanggal mulai tidak boleh melebihi tanggal akhir.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '7 Hari Terakhir' }));
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({
          reason: 'mortality',
          dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          dateTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          page: 1,
        }),
        expect.any(AbortSignal),
      ),
    );
  });

  it('pre-fills restock notes and shows harvest reference alert when opened from harvest shortcut', async () => {
    openInventoryPage(
      '?action=restock&notes=Hasil+sortir+panen+Kolam+A1+%E2%80%94+24+Nov+2026&harvestWeight=36.50&harvestFish=100',
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Berat Masuk')).toHaveValue('');
    expect(within(dialog).getByLabelText('Jumlah Ikan')).toHaveValue('');
    expect(within(dialog).getByLabelText(/Catatan \/ Referensi/)).toHaveValue(
      'Hasil sortir panen Kolam A1 — 24 Nov 2026',
    );
    expect(
      within(dialog).getByText(
        /Panen tercatat 100 ekor \/ 36,50 kg\. Timbang dan hitung ulang ikan yang layak dijual/,
      ),
    ).toBeInTheDocument();
  });

  it('exports filtered inventory movements CSV', async () => {
    vi.mocked(downloadCsvExport).mockResolvedValue('mutasi-stok.csv');
    openInventoryPage();
    const user = userEvent.setup();

    await screen.findByText('Sortir Kolam A1');
    await user.selectOptions(
      screen.getByLabelText('Filter alasan mutasi'),
      'restock',
    );
    await waitFor(() =>
      expect(fetchInventoryMovements).toHaveBeenLastCalledWith(
        expect.objectContaining({ reason: 'restock' }),
        expect.any(AbortSignal),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('inventory-movements', {
        reason: 'restock',
      }),
    );
  });
});
