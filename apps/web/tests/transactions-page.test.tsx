import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import { downloadCsvExport } from '../src/api/exports';
import { recordInventoryMovement } from '../src/api/inventory';
import { fetchAdminProduct, type AdminProduct } from '../src/api/product';
import {
  createTransaction,
  fetchTransactions,
  voidTransaction,
  type TransactionRecord,
} from '../src/api/transaction';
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
  availableWeightKg: 26.9,
  availableFishCount: 73,
  imageUrl: null,
  whatsappNumber: '6281234567890',
  storeAddress: 'Jl. Raya Kolam Mandiri No. 12, Bogor',
  operatingHours: 'Senin–Minggu, 07.00–17.00 WIB',
  isActive: true,
  updatedAt: '2026-11-24T12:00:00.000Z',
};

const completedTx: TransactionRecord = {
  id: 'tx-1',
  productId: 'prod-1',
  transactionDate: '2026-11-24',
  fishCount: 7,
  weightKg: 3.1,
  pricePerKgIdr: 45000,
  cashInflowIdr: 139500,
  pickupMethod: 'cod',
  buyerName: 'Budi Santoso',
  notes: 'Dibersihkan',
  status: 'completed',
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
  voidedByName: null,
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  createdAt: '2026-11-24T03:30:00.000Z',
};

const voidedTx: TransactionRecord = {
  id: 'tx-2',
  productId: 'prod-1',
  transactionDate: '2026-11-23',
  fishCount: 7,
  weightKg: 3.1,
  pricePerKgIdr: 45000,
  cashInflowIdr: 139500,
  pickupMethod: 'pickup_at_store',
  buyerName: 'Rina',
  notes: 'Salah catat',
  status: 'voided',
  voidReason: 'Salah memasukkan berat transaksi',
  voidedAt: '2026-11-23T05:00:00.000Z',
  voidedBy: 'admin-1',
  voidedByName: 'Fathir',
  createdBy: 'admin-1',
  createdByName: 'Fathir',
  createdAt: '2026-11-23T03:00:00.000Z',
};

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
}));
vi.mock('../src/api/transaction', async (original) => ({
  ...(await original<typeof import('../src/api/transaction')>()),
  fetchTransactions: vi.fn(),
  createTransaction: vi.fn(),
  voidTransaction: vi.fn(),
}));
vi.mock('../src/api/inventory', async (original) => ({
  ...(await original<typeof import('../src/api/inventory')>()),
  recordInventoryMovement: vi.fn(),
}));
vi.mock('../src/api/exports', async (original) => ({
  ...(await original<typeof import('../src/api/exports')>()),
  downloadCsvExport: vi.fn(),
}));

function setupUserWithClipboard() {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  return { user, writeText };
}

function openTransactionsPage(search = '') {
  window.history.replaceState(null, '', `/dashboard/transactions${search}`);
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();

  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
  vi.mocked(fetchTransactions).mockResolvedValue({
    transactions: [completedTx, voidedTx],
    summary: {
      completedCount: 1,
      totalCashInflowIdr: 139500,
      totalSoldWeightKg: 3.1,
      totalSoldFishCount: 7,
    },
    pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
  });
});

describe('TransactionsPage', () => {
  it('auto-calculates cash inflow, creates a sale, opens WA receipt modal, and copies formatted receipt', async () => {
    const { user, writeText } = setupUserWithClipboard();
    const today = getTodayJakartaYmd();
    const savedTx: TransactionRecord = {
      ...completedTx,
      id: 'tx-3',
      transactionDate: today,
      fishCount: 7,
      weightKg: 3.1,
      pricePerKgIdr: 43000,
      cashInflowIdr: 133300,
      pickupMethod: 'deliver',
      buyerName: 'Warung Sari',
      notes: 'Antar jam 10',
    };

    vi.mocked(createTransaction).mockResolvedValueOnce({
      transaction: savedTx,
      product: {
        ...initialProduct,
        availableWeightKg: 23.8,
        availableFishCount: 66,
      },
      movement: {
        id: 'mov-3',
        productId: 'prod-1',
        transactionId: 'tx-3',
        reason: 'sale',
        deltaWeightKg: -3.1,
        deltaFishCount: -7,
        balanceWeightKg: 23.8,
        balanceFishCount: 66,
        notes: 'Penjualan • Warung Sari',
        createdBy: 'admin-1',
        createdByName: 'Fathir',
        createdAt: '2026-11-24T03:30:00.000Z',
      },
      message: 'Transaksi penjualan berhasil disimpan.',
    });

    openTransactionsPage();

    expect(
      await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i),
    ).toBeInTheDocument();

    // Default filter is 7 Hari Terakhir
    expect(
      screen.getByRole('button', { name: /7 Hari Terakhir/i }),
    ).toBeInTheDocument();

    const priceInput = screen.getByLabelText(/Harga per Kg/i);
    expect(priceInput).toHaveValue('45000');

    await user.type(screen.getByLabelText(/Nama Pembeli/i), 'Warung Sari');
    await user.type(screen.getByLabelText(/Berat Terjual/i), '3.10');
    await user.type(screen.getByLabelText(/Jumlah Ikan Terjual/i), '7');

    await user.clear(priceInput);
    await user.type(priceInput, '43000');
    expect(
      screen.getByRole('button', { name: /Reset ke harga produk/i }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Catatan \(opsional\)/i),
      'Antar jam 10',
    );
    await user.click(screen.getByRole('radio', { name: 'Diantar' }));

    expect(
      screen.getByText(/3,10 kg × Rp 43\.000 = Rp 133\.300/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Saldo setelah transaksi: 23,80 kg • 66 ekor/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Simpan Transaksi/i }));

    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith({
        transactionDate: today,
        fishCount: 7,
        weightKg: 3.1,
        pricePerKgIdr: 43000,
        pickupMethod: 'deliver',
        buyerName: 'Warung Sari',
        notes: 'Antar jam 10',
      });
    });

    const dialog = await screen.findByRole('dialog', {
      name: /Struk Pembelian WhatsApp/i,
    });
    expect(
      within(dialog).getByText(/\*STRUK PEMBELIAN — USAHA GURAME\*/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Pengambilan: Diantar/),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/\*Total Bayar: Rp 133\.300\*/),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /Salin Teks Struk/i }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0]?.[0]).toContain(
      '*STRUK PEMBELIAN — USAHA GURAME*',
    );
    expect(writeText.mock.calls[0]?.[0]).toContain(
      'Terima kasih atas pembelian Anda.',
    );
    expect(
      await within(dialog).findByText(/Struk berhasil disalin ke clipboard/i),
    ).toBeInTheDocument();
  });

  it('shows insufficient stock warning and opens InventoryDialog in-place without losing form state', async () => {
    const user = userEvent.setup();
    vi.mocked(recordInventoryMovement).mockResolvedValueOnce({
      product: {
        ...initialProduct,
        availableWeightKg: 36.9,
        availableFishCount: 103,
      },
      movement: {
        id: 'mov-restock',
        productId: 'prod-1',
        transactionId: null,
        reason: 'restock',
        deltaWeightKg: 10,
        deltaFishCount: 30,
        balanceWeightKg: 36.9,
        balanceFishCount: 103,
        notes: 'Tambah dari kolam',
        createdBy: 'admin-1',
        createdByName: 'Fathir',
        createdAt: '2026-11-24T04:00:00.000Z',
      },
      message: 'Stok siap jual berhasil ditambahkan.',
    });

    openTransactionsPage();
    await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i);

    await user.type(screen.getByLabelText(/Nama Pembeli/i), 'Restoran Jaya');
    await user.type(screen.getByLabelText(/Berat Terjual/i), '30');
    await user.type(screen.getByLabelText(/Jumlah Ikan Terjual/i), '80');

    expect(
      screen.getByText(/Berat transaksi \(30,00 kg\) melebihi stok siap jual/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Jumlah ikan \(80 ekor\) melebihi stok hidup/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tambah Stok Jual/i }));

    const stockDialog = await screen.findByRole('dialog', {
      name: /Tambah Stok Jual/i,
    });
    await user.type(within(stockDialog).getByLabelText(/Berat/i), '10');
    await user.type(within(stockDialog).getByLabelText(/Jumlah Ikan/i), '30');
    await user.click(
      within(stockDialog).getByRole('button', { name: /Simpan Tambah Stok/i }),
    );

    await waitFor(() => {
      expect(recordInventoryMovement).toHaveBeenCalledWith({
        reason: 'restock',
        weightKg: 10,
        fishCount: 30,
        notes: '',
      });
    });

    // Form inputs are preserved and live stock is updated
    expect(screen.getByLabelText(/Berat Terjual/i)).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByLabelText(/Nama Pembeli/i)).toHaveValue('Restoran Jaya');
    expect(screen.getByLabelText(/Berat Terjual/i)).toHaveValue('30');
    expect(screen.getByLabelText(/Jumlah Ikan Terjual/i)).toHaveValue('80');
    expect(
      screen.getByText(/Stok tersedia: 36,90 kg • 103 ekor/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/melebihi stok siap jual/i),
    ).not.toBeInTheDocument();
  });

  it('links insufficient-stock alerts via aria-describedby and keeps Reset ke harga produk visible when price is cleared', async () => {
    const user = userEvent.setup();
    openTransactionsPage();
    await screen.findByText(/Stok tersedia: 26,90 kg • 73 ekor/i);

    const weightInput = screen.getByLabelText(/Berat Terjual/i);
    const fishInput = screen.getByLabelText(/Jumlah Ikan Terjual/i);
    const priceInput = screen.getByLabelText(/Harga per Kg/i);

    await user.type(weightInput, '30');
    await user.type(fishInput, '80');

    expect(weightInput).toHaveAttribute('aria-invalid', 'true');
    const weightDescribedId = weightInput.getAttribute('aria-describedby');
    expect(weightDescribedId).toBeTruthy();
    expect(document.getElementById(weightDescribedId!)).toHaveTextContent(
      /melebihi stok siap jual/i,
    );

    expect(fishInput).toHaveAttribute('aria-invalid', 'true');
    const fishDescribedId = fishInput.getAttribute('aria-describedby');
    expect(fishDescribedId).toBeTruthy();
    expect(document.getElementById(fishDescribedId!)).toHaveTextContent(
      /melebihi stok hidup/i,
    );

    await user.clear(priceInput);
    expect(
      screen.getByRole('button', { name: /Reset ke harga produk/i }),
    ).toBeInTheDocument();
  });

  it('copies row receipt in 1 click, hides copy on voided rows, and voids a transaction with reason', async () => {
    const { user, writeText } = setupUserWithClipboard();
    vi.mocked(voidTransaction).mockResolvedValueOnce({
      transaction: {
        ...completedTx,
        status: 'voided',
        voidReason: 'Salah timbang',
        voidedAt: '2026-11-24T04:00:00.000Z',
        voidedBy: 'admin-1',
        voidedByName: 'Fathir',
      },
      product: {
        ...initialProduct,
        availableWeightKg: 30,
        availableFishCount: 80,
      },
      movement: {
        id: 'mov-void',
        productId: 'prod-1',
        transactionId: 'tx-1',
        reason: 'void_reversal',
        deltaWeightKg: 3.1,
        deltaFishCount: 7,
        balanceWeightKg: 30,
        balanceFishCount: 80,
        notes: 'Salah timbang',
        createdBy: 'admin-1',
        createdByName: 'Fathir',
        createdAt: '2026-11-24T04:00:00.000Z',
      },
      message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
    });

    openTransactionsPage();

    const tableRegion = await screen.findByRole('region', {
      name: /Daftar Transaksi/i,
    });
    const rows = within(tableRegion).getAllByRole('row');
    // Header + 2 rows; only the completed row has "Salin Struk WA" and "Batalkan"
    expect(rows).toHaveLength(3);
    expect(
      within(tableRegion).getAllByRole('button', { name: /Salin Struk WA/i }),
    ).toHaveLength(1);
    expect(
      within(tableRegion).getByText('Stok dipulihkan'),
    ).toBeInTheDocument();

    await user.click(
      within(tableRegion).getByRole('button', { name: /Salin Struk WA/i }),
    );
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });

    await user.click(
      within(tableRegion).getByRole('button', { name: /Batalkan/i }),
    );

    const voidDialog = await screen.findByRole('dialog', {
      name: /Batalkan Transaksi/i,
    });
    expect(
      within(voidDialog).getByText(/24 Nov 2026 • Budi Santoso/),
    ).toBeInTheDocument();
    expect(within(voidDialog).getByText(/\+3,10 kg/)).toBeInTheDocument();

    // Validation requires voidReason
    await user.click(
      within(voidDialog).getByRole('button', { name: /Batalkan Transaksi/i }),
    );
    expect(
      within(voidDialog).getByText(/Alasan pembatalan wajib diisi\./i),
    ).toBeInTheDocument();
    expect(voidTransaction).not.toHaveBeenCalled();

    await user.type(
      within(voidDialog).getByLabelText(/Alasan Pembatalan/i),
      'Salah timbang',
    );
    await user.click(
      within(voidDialog).getByRole('button', { name: /Batalkan Transaksi/i }),
    );

    await waitFor(() => {
      expect(voidTransaction).toHaveBeenCalledWith('tx-1', {
        voidReason: 'Salah timbang',
      });
    });

    expect(
      screen.getByText(/Stok tersedia: 30,00 kg • 80 ekor/i),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'Daftar Transaksi' }),
      ).toHaveFocus();
    });
  });

  it('omits createdAt time in WA receipt for backdated transactions and keeps it for same-day entries', async () => {
    const { user, writeText } = setupUserWithClipboard();
    const backdatedTx: TransactionRecord = {
      ...completedTx,
      id: 'tx-backdated',
      transactionDate: '2026-11-22',
      createdAt: '2026-11-24T03:30:00.000Z',
    };
    vi.mocked(fetchTransactions).mockResolvedValueOnce({
      transactions: [completedTx, backdatedTx],
      summary: {
        completedCount: 2,
        totalCashInflowIdr: 279000,
        totalSoldWeightKg: 6.2,
        totalSoldFishCount: 14,
      },
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    });

    openTransactionsPage();
    const tableRegion = await screen.findByRole('region', {
      name: /Daftar Transaksi/i,
    });
    const copyButtons = within(tableRegion).getAllByRole('button', {
      name: /Salin Struk WA/i,
    });

    await user.click(copyButtons[0]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain('24 Nov 2026 • 10.30 WIB');

    await user.click(copyButtons[1]!);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]?.[0]).toContain('\n22 Nov 2026\n');
    expect(writeText.mock.calls[1]?.[0]).not.toContain('10.30 WIB');
  });

  it('supports filters, error/retry, empty state, and ?action=create focus', async () => {
    const user = userEvent.setup();
    vi.mocked(fetchTransactions)
      .mockRejectedValueOnce(new Error('Network fail'))
      .mockResolvedValue({
        transactions: [],
        summary: {
          completedCount: 0,
          totalCashInflowIdr: 0,
          totalSoldWeightKg: 0,
          totalSoldFishCount: 0,
        },
        pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
      });

    openTransactionsPage('?action=create');

    expect(
      await screen.findByText(/Data belum dapat dimuat/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tanggal Transaksi$/i)).toHaveFocus();

    await user.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(await screen.findByText(/Belum ada transaksi/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/Filter metode pengambilan/i),
      'cod',
    );
    await user.selectOptions(
      screen.getByLabelText(/Filter status transaksi/i),
      'completed',
    );

    await waitFor(() => {
      expect(fetchTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          pickupMethod: 'cod',
          status: 'completed',
          page: 1,
          limit: 20,
        }),
        expect.any(AbortSignal),
      );
    });

    vi.mocked(downloadCsvExport).mockResolvedValue('transaksi.csv');
    await user.click(screen.getByRole('button', { name: 'Unduh CSV' }));
    await waitFor(() =>
      expect(downloadCsvExport).toHaveBeenCalledWith('transactions', {
        dateFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        dateTo: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        pickupMethod: 'cod',
        status: 'completed',
      }),
    );
  });
});
