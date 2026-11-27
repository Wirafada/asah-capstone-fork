import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import {
  createHarvest,
  deleteHarvest,
  fetchHarvests,
  updateHarvest,
  type HarvestRecord,
} from '../src/api/harvest';
import { fetchInventoryMovements } from '../src/api/inventory';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import App from '../src/app';
import { getTodayJakartaYmd } from '../src/lib/format';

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
  availableWeightKg: 0,
  availableFishCount: 0,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
  isActive: true,
  updatedAt: '2026-11-24T12:00:00.000Z',
};

const sampleHarvests: HarvestRecord[] = [
  {
    id: 'harv-1',
    harvestDate: '2026-11-24',
    fishCount: 100,
    weightKg: 36.5,
    pondLocation: 'Kolam A1',
    notes: '80 ekor siap jual; 20 dikembalikan',
    createdBy: 'admin-1',
    createdByName: 'Fathir',
    updatedBy: 'admin-1',
    updatedByName: 'Fathir',
    createdAt: '2026-11-24T01:00:00.000Z',
    updatedAt: '2026-11-24T01:00:00.000Z',
  },
];

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/harvest', async (original) => ({
  ...(await original<typeof import('../src/api/harvest')>()),
  fetchHarvests: vi.fn(),
  createHarvest: vi.fn(),
  updateHarvest: vi.fn(),
  deleteHarvest: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  fetchInventoryMovements: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function openHarvestsPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/harvests${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchHarvests).mockResolvedValue({
    harvests: sampleHarvests,
    summary: {
      totalHarvestedWeightKg: 36.5,
      totalHarvestedFishCount: 100,
    },
    pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
  });
  vi.mocked(fetchInventoryMovements).mockResolvedValue({
    movements: [],
    pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
  });
});

describe('HarvestsPage', () => {
  it('loads Bulan Ini summary and creates a harvest note with live average calculation', async () => {
    const today = getTodayJakartaYmd();
    vi.mocked(createHarvest).mockResolvedValueOnce({
      harvest: {
        ...sampleHarvests[0]!,
        id: 'harv-2',
        harvestDate: today,
        fishCount: 80,
        weightKg: 32,
        pondLocation: 'Kolam B2',
        notes: 'Sortir pagi',
      },
      message: 'Catatan panen berhasil disimpan.',
    });

    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();
    expect(await screen.findAllByText('100 ekor • 36,50 kg')).not.toHaveLength(
      0,
    );
    expect(screen.getByText('Total Panen Bulan Ini')).toBeInTheDocument();

    const fishInput = screen.getByLabelText('Jumlah Ikan Dipanen');
    const weightInput = screen.getByLabelText('Total Berat Panen');
    await user.type(fishInput, '100');
    await user.type(weightInput, '36.50');

    expect(screen.getByText('~2,74 ekor/kg')).toBeInTheDocument();

    await user.clear(fishInput);
    await user.type(fishInput, '80');
    await user.clear(weightInput);
    await user.type(weightInput, '32');
    await user.type(screen.getByLabelText(/Lokasi \/ Nama Kolam/), 'Kolam B2');
    await user.type(
      screen.getByLabelText(/Catatan Panen \/ Sortir/),
      'Sortir pagi',
    );

    await user.click(
      screen.getByRole('button', { name: 'Simpan Catatan Panen' }),
    );

    await waitFor(() => expect(createHarvest).toHaveBeenCalledTimes(1));
    expect(createHarvest).toHaveBeenCalledWith({
      harvestDate: today,
      fishCount: 80,
      weightKg: 32,
      pondLocation: 'Kolam B2',
      notes: 'Sortir pagi',
    });
  });

  it('edits and deletes a harvest note via ActionSheet dialogs', async () => {
    vi.mocked(updateHarvest).mockResolvedValueOnce({
      harvest: {
        ...sampleHarvests[0]!,
        fishCount: 105,
      },
      message: 'Catatan panen berhasil diperbarui.',
    });
    vi.mocked(deleteHarvest).mockResolvedValueOnce({
      deletedId: 'harv-1',
      message: 'Catatan panen berhasil dihapus.',
    });

    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findAllByText('80 ekor siap jual; 20 dikembalikan'),
    ).not.toHaveLength(0);

    await user.click(screen.getAllByRole('button', { name: /^Edit\b/ })[0]!);
    const editDialog = await screen.findByRole('dialog');
    const editFish = within(editDialog).getByLabelText('Jumlah Ikan Dipanen');
    await user.clear(editFish);
    await user.type(editFish, '105');
    await user.click(
      within(editDialog).getByRole('button', { name: 'Simpan Perubahan' }),
    );

    await waitFor(() => expect(updateHarvest).toHaveBeenCalledTimes(1));
    expect(updateHarvest).toHaveBeenCalledWith('harv-1', {
      harvestDate: '2026-11-24',
      fishCount: 105,
      weightKg: 36.5,
      pondLocation: 'Kolam A1',
      notes: '80 ekor siap jual; 20 dikembalikan',
    });

    await user.click(screen.getAllByRole('button', { name: /^Hapus\b/ })[0]!);
    const deleteDialog = await screen.findByRole('dialog');
    expect(
      within(deleteDialog).getByText(
        /Menghapus catatan panen tidak mengubah stok siap jual/,
      ),
    ).toBeInTheDocument();
    await user.click(
      within(deleteDialog).getByRole('button', { name: 'Hapus Catatan' }),
    );

    await waitFor(() => expect(deleteHarvest).toHaveBeenCalledWith('harv-1'));
  });

  it('navigates to Inventory restock dialog with pre-filled harvest origin note only and returns on cancel', async () => {
    openHarvestsPage();
    const user = userEvent.setup();

    const shortcutButtons = await screen.findAllByRole('button', {
      name: /Buka Form Stok Jual/,
    });
    await user.click(shortcutButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Tambah Stok Jual' }),
    ).toBeInTheDocument();

    expect(within(dialog).getByLabelText('Berat Masuk')).toHaveValue('');
    expect(within(dialog).getByLabelText('Jumlah Ikan')).toHaveValue('');
    expect(within(dialog).getByLabelText(/Catatan \/ Referensi/)).toHaveValue(
      'Hasil sortir panen Kolam A1 — 24 Nov 2026',
    );
    expect(
      within(dialog).getByText(
        /Panen tercatat 100 ekor \/ 36,50 kg\. Timbang dan hitung ulang ikan yang layak dijual; angka panen tidak disalin ke stok\./,
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Batal' }));
    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/dashboard/harvests');
  });

  it('validates form inputs, handles fetch errors, empty state, pagination, and ?action=create', async () => {
    vi.mocked(fetchHarvests)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        harvests: sampleHarvests,
        summary: {
          totalHarvestedWeightKg: 36.5,
          totalHarvestedFishCount: 100,
        },
        pagination: { page: 1, limit: 20, total: 25, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        harvests: [],
        summary: {
          totalHarvestedWeightKg: 0,
          totalHarvestedFishCount: 0,
        },
        pagination: { page: 2, limit: 20, total: 0, totalPages: 1 },
      });

    openHarvestsPage('?action=create');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('button', { name: 'Muat ulang' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Tanggal Panen')).toHaveFocus();

    await user.type(screen.getByLabelText('Jumlah Ikan Dipanen'), '0');
    await user.type(screen.getByLabelText('Total Berat Panen'), '1.234');
    await user.click(
      screen.getByRole('button', { name: 'Simpan Catatan Panen' }),
    );
    expect(
      screen.getByText('Jumlah ikan (ekor) minimal 1 ekor.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Total berat (kg) maksimal 2 angka di belakang koma.'),
    ).toBeInTheDocument();
    expect(createHarvest).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Muat ulang' }));
    expect(
      await screen.findByText('Halaman 1 dari 2 (25 catatan)'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Berikutnya' }));
    expect(
      await screen.findByText('Belum ada catatan panen'),
    ).toBeInTheDocument();
  });

  it('filters by date range presets, validates custom dates, and filters by pond location', async () => {
    openHarvestsPage();
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: 'Catatan panen' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bulan Ini' }));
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

    await user.click(screen.getByRole('button', { name: 'Semua Tanggal' }));
    await waitFor(() =>
      expect(fetchHarvests).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1 }),
        expect.any(AbortSignal),
      ),
    );

    await user.type(screen.getByLabelText('Filter lokasi kolam'), 'A1');
    await waitFor(() =>
      expect(fetchHarvests).toHaveBeenLastCalledWith(
        expect.objectContaining({ pondLocation: 'A1', page: 1 }),
        expect.any(AbortSignal),
      ),
    );

    vi.mocked(downloadCsvExport).mockResolvedValue('panen.csv');
    await user.click(
      screen.getByRole('button', { name: 'Unduh CSV riwayat panen' }),
    );
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('harvests', {
        pondLocation: 'A1',
      }),
    );
  });
});
