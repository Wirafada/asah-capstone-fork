import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import {
  fetchAdminProduct,
  updateAdminProduct,
  type AdminProduct,
} from '../src/api/product';
import App from '../src/app';

const session = vi.hoisted(
  () =>
    ({
      status: 'authenticated',
      user: {
        id: 'admin',
        name: 'Admin',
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

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn(),
  updateAdminProduct: vi.fn(),
}));

function openProductPage() {
  window.history.replaceState(null, '', '/dashboard/product');
  return render(<App />);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  vi.mocked(fetchAdminProduct).mockResolvedValue(initialProduct);
});

describe('AdminLayout & ProductSettingsPage', () => {
  it('loads product settings, shows header stock pill, and updates live previews', async () => {
    openProductPage();
    expect(
      await screen.findByRole('heading', { name: 'Produk & toko' }),
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText('Stok siap jual 26,90 kg • 73 ekor'),
    ).toBeInTheDocument();
    expect(screen.getByText('Rp 45.000 / kg')).toBeInTheDocument();
    expect(screen.getByText(/Rp 135\.000/)).toBeInTheDocument();

    const user = userEvent.setup();
    const priceInput = screen.getByLabelText('Harga per Kilogram');
    await user.clear(priceInput);
    await user.type(priceInput, '50000');

    expect(screen.getByText('Rp 50.000 / kg')).toBeInTheDocument();
    expect(screen.getByText(/Rp 150\.000/)).toBeInTheDocument();

    const waLink = screen.getByRole('link', { name: /Tes Buka Link WA/i });
    expect(waLink).toHaveAttribute(
      'href',
      expect.stringContaining('https://wa.me/6281234567890?text='),
    );
  });

  it('validates invalid fields before submitting and saves valid changes', async () => {
    vi.mocked(updateAdminProduct).mockResolvedValue({
      product: {
        ...initialProduct,
        pricePerKgIdr: 52000,
        whatsappNumber: '6281999888777',
      },
      message: 'Pengaturan produk dan toko berhasil disimpan.',
    });

    openProductPage();
    const user = userEvent.setup();
    const nameInput = await screen.findByLabelText('Nama Produk');
    await user.clear(nameInput);
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(screen.getByText('Nama produk wajib diisi.')).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.type(nameInput, 'Ikan Gurame Segar');
    const priceInput = screen.getByLabelText('Harga per Kilogram');
    await user.clear(priceInput);
    await user.type(priceInput, '52000');
    const waInput = screen.getByLabelText('Nomor WhatsApp Tujuan');
    await user.clear(waInput);
    await user.type(waInput, '081999888777');

    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(updateAdminProduct).toHaveBeenCalledOnce());
    expect(updateAdminProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ikan Gurame Segar',
        pricePerKgIdr: 52000,
        whatsappNumber: '081999888777',
        imageUrl: null,
      }),
    );
    expect(screen.getByLabelText('Nomor WhatsApp Tujuan')).toHaveValue(
      '6281999888777',
    );
  });

  it('displays Indonesian comma decimals, converts dot input to comma on submit, and validates precision', async () => {
    vi.mocked(updateAdminProduct).mockResolvedValue({
      product: { ...initialProduct, avgFishPerKg: 2.75 },
      message: 'Pengaturan produk dan toko berhasil disimpan.',
    });

    openProductPage();
    const user = userEvent.setup();
    const avgFishInput = await screen.findByLabelText('Rata-rata Ikan per Kg');
    const minOrderInput = screen.getByLabelText('Minimal Pemesanan');
    const thresholdInput = screen.getByLabelText('Batas Stok Menipis');

    expect(avgFishInput).toHaveValue('2,50');
    expect(minOrderInput).toHaveValue('1,00');
    expect(thresholdInput).toHaveValue('10,00');

    await user.clear(thresholdInput);
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(
      screen.getByText('Batas stok menipis minimal 0 kg.'),
    ).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.type(thresholdInput, '10');
    await user.clear(avgFishInput);
    await user.type(avgFishInput, '2.755');
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(avgFishInput).toHaveValue('2,755');
    expect(
      screen.getByText(
        'Rata-rata ikan per kg maksimal 2 angka di belakang koma.',
      ),
    ).toBeInTheDocument();
    expect(updateAdminProduct).not.toHaveBeenCalled();

    await user.clear(avgFishInput);
    await user.type(avgFishInput, '2.75');
    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(updateAdminProduct).toHaveBeenCalledOnce());
    expect(avgFishInput).toHaveValue('2,75');
    expect(updateAdminProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        avgFishPerKg: 2.75,
        lowStockThresholdKg: 10,
      }),
    );
  });

  it('retries failed product load and surfaces API save errors', async () => {
    vi.mocked(fetchAdminProduct)
      .mockRejectedValueOnce(new AxiosError('Network Error'))
      .mockResolvedValueOnce(initialProduct);
    vi.mocked(updateAdminProduct).mockRejectedValueOnce(
      new AxiosError('HTTP error', undefined, undefined, undefined, {
        status: 400,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Periksa kembali data yang Anda masukkan.',
            details: [
              {
                path: 'body.whatsappNumber',
                message: 'Nomor WhatsApp tidak valid.',
              },
            ],
          },
        },
      }),
    );

    openProductPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Coba lagi' }));

    expect(
      await screen.findByRole('heading', { name: 'Produk & toko' }),
    ).toBeInTheDocument();

    const imageInput = screen.getByLabelText(/URL Foto Produk/);
    await user.type(imageInput, 'not-a-url');
    const previewImg = screen.getByAltText('Pratinjau foto Ikan Gurame Segar');
    expect(previewImg.getAttribute('src')).not.toBe('not-a-url');
    await user.click(
      screen.getByRole('button', { name: 'Gunakan foto bawaan' }),
    );
    expect(imageInput).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));
    expect(
      await screen.findByText('Nomor WhatsApp tidak valid.'),
    ).toBeInTheDocument();
  });

  it('synchronizes ThemeToggle controls and opens mobile Aksi Cepat sheet', async () => {
    openProductPage();
    await screen.findByRole('heading', { name: 'Produk & toko' });

    const user = userEvent.setup();
    const toggles = screen.getAllByRole('button', { name: 'Mode gelap' });
    expect(toggles).toHaveLength(2);
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'false');
    expect(toggles[1]).toHaveAttribute('aria-pressed', 'false');

    await user.click(toggles[0]!);
    expect(toggles[0]).toHaveAttribute('aria-pressed', 'true');
    expect(toggles[1]).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: 'Aksi Cepat' }));
    expect(
      screen.getByText('Pilih tindakan cepat untuk pengelolaan kolam & toko.'),
    ).toBeInTheDocument();
  });
});
