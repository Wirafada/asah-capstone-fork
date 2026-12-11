import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import {
  changePassword,
  forgotPassword,
  resetPassword,
  signIn,
  signOut,
} from '../src/api/auth';
import App from '../src/app';

const session = vi.hoisted(
  () => ({ status: 'anonymous', user: null, notice: null }) as SessionSnapshot,
);
vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/auth', async (original) => ({
  ...(await original<typeof import('../src/api/auth')>()),
  signIn: vi.fn(),
  signOut: vi.fn(),
  changePassword: vi.fn(),
  forgotPassword: vi.fn(),
  resetPassword: vi.fn(),
  retrySession: vi.fn(),
}));
vi.mock('../src/api/product', async (original) => ({
  ...(await original<typeof import('../src/api/product')>()),
  fetchAdminProduct: vi.fn().mockResolvedValue({
    id: 'prod-1',
    slug: 'gurame-segar',
    nama_produk: 'Ikan Gurame Segar',
    deskripsi: 'Gurame sehat dari kolam sendiri.',
    harga_per_kg_rp: 45000,
    rata_ikan_per_kg: 2.5,
    minimal_pemesanan_kg: 1,
    batas_stok_menipis_kg: 10,
    saldo_kg: 26.9,
    saldo_ekor: 73,
    url_foto: null,
    nomor_whatsapp: '6281234567890',
    alamat: 'Bogor',
    jam_operasional: '07.00-17.00',
    aktif: true,
    tanggal_update: '2026-11-24',
    sumber_data: 'sistem',
    ref_sumber: 'ADMIN',
    diperbarui_pada: '2026-11-24T12:00:00+07:00',
  }),
}));
vi.mock('../src/api/dashboard', async (original) => ({
  ...(await original<typeof import('../src/api/dashboard')>()),
  fetchDashboardSummary: vi.fn().mockResolvedValue({
    periode: {
      tanggal_mulai: '2026-11-18',
      tanggal_akhir: '2026-11-24',
      granularitas_seri: 'hari',
    },
    ringkasan_stok: {
      saldo_kg: 26.9,
      saldo_ekor: 73,
      batas_stok_menipis_kg: 10,
      stok_menipis: false,
      harga_per_kg_rp: 45000,
    },
    penjualan: {
      jumlah_selesai: 0,
      total_rp: 0,
      total_berat_kg: 0,
      total_ekor: 0,
      rata_harga_per_kg_rp: 0,
      rincian_metode_pengambilan: [
        {
          metode_pengambilan: 'lokasi',
          jumlah: 0,
          persentase: 0,
          berat_kg: 0,
          total_rp: 0,
        },
        {
          metode_pengambilan: 'cod',
          jumlah: 0,
          persentase: 0,
          berat_kg: 0,
          total_rp: 0,
        },
        {
          metode_pengambilan: 'antar',
          jumlah: 0,
          persentase: 0,
          berat_kg: 0,
          total_rp: 0,
        },
      ],
      seri_kas_masuk: [],
    },
    kematian: {
      jumlah_kejadian: 0,
      berat_kg: 0,
      jumlah_ekor: 0,
      estimasi_kerugian_rp: 0,
    },
    panen_vs_stok_masuk: {
      panen_berat_kg: 0,
      panen_ekor: 0,
      masuk_berat_kg: 0,
      masuk_ekor: 0,
    },
  }),
}));
const admin = {
  id: 'admin',
  name: 'Admin',
  email: 'admin@example.test',
  role: 'admin' as const,
};
function failure(
  status: number,
  code: string,
  message: string,
  details?: { path: string; message: string }[],
) {
  return new AxiosError('HTTP error', undefined, undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { error: { code, message, details } },
  });
}

function open(path: string) {
  window.history.replaceState(null, '', path);
  return render(<App />);
}
beforeEach(() => {
  vi.clearAllMocks();
  session.status = 'anonymous';
  session.user = null;
  session.notice = null;
  window.history.replaceState(null, '', '/');
});
describe('authentication routes and forms', () => {
  it('protects the dashboard and shows a loading state until session restoration finishes', () => {
    session.status = 'loading';
    const view = open('/dashboard');
    expect(screen.getByRole('status')).toHaveTextContent('Memeriksa sesi');
    expect(
      screen.queryByRole('heading', { name: 'Ringkasan' }),
    ).not.toBeInTheDocument();
    session.status = 'anonymous';
    view.rerender(<App />);
    expect(
      screen.getByRole('heading', { name: 'Masuk admin' }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });
  it('redirects authenticated visitors from login to the admin shell', async () => {
    session.status = 'authenticated';
    session.user = admin;
    open('/login');
    expect(
      await screen.findByRole('heading', { name: 'Ringkasan usaha' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Ubah Kata Sandi' }),
    ).toHaveAttribute('href', '/settings/password');
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeInTheDocument();
  });
  it('validates required fields and prevents submitting empty credentials', async () => {
    open('/login');
    expect(
      screen.queryByRole('link', { name: /Kembali ke beranda/i }),
    ).not.toBeInTheDocument();
    const passwordInput = screen.getByLabelText('Kata sandi', { exact: true });
    expect(passwordInput).not.toHaveAttribute('placeholder');
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleButton = screen.getByRole('button', {
      name: 'Tampilkan kata sandi',
    });
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false');
    expect(toggleButton).toHaveAttribute('aria-describedby');
    await userEvent.click(toggleButton);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(toggleButton).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(screen.getByText('Email wajib diisi.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(signIn).not.toHaveBeenCalled();
  });
  it('logs in and redirects to dashboard with success feedback', async () => {
    vi.mocked(signIn).mockImplementation(async () => {
      session.status = 'authenticated';
      session.user = admin;
      return 'Berhasil masuk.';
    });
    open('/login');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), admin.email);
    await user.type(
      screen.getByLabelText('Kata sandi', { exact: true }),
      'a long test password',
    );
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(
      await screen.findByRole('heading', { name: 'Ringkasan usaha' }),
    ).toBeInTheDocument();
    expect(signIn).toHaveBeenCalledWith(admin.email, 'a long test password');
  });
  it('disables duplicate submissions and preserves fields after a network failure', async () => {
    let reject!: (error: unknown) => void;
    vi.mocked(signIn).mockReturnValue(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    open('/login');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), admin.email);
    await user.type(
      screen.getByLabelText('Kata sandi', { exact: true }),
      'password',
    );
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(screen.getByRole('button', { name: 'Memproses…' })).toBeDisabled();
    reject(new AxiosError('Network Error'));
    expect(
      await screen.findByText(/Tidak dapat terhubung ke server/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue(admin.email);
    expect(screen.getByLabelText('Kata sandi', { exact: true })).toHaveValue(
      'password',
    );
    expect(signIn).toHaveBeenCalledOnce();
  });
  it('shows backend field errors and rate-limit warnings', async () => {
    vi.mocked(signIn)
      .mockRejectedValueOnce(
        failure(400, 'VALIDATION_ERROR', 'Periksa data.', [
          { path: 'body.email', message: 'Masukkan alamat email yang valid.' },
        ]),
      )
      .mockRejectedValueOnce(
        failure(429, 'RATE_LIMITED', 'Terlalu banyak percobaan.'),
      );
    open('/login');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'bad');
    await user.type(
      screen.getByLabelText('Kata sandi', { exact: true }),
      'password',
    );
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(
      await screen.findByText('Masukkan alamat email yang valid.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Masuk' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Terlalu banyak percobaan.',
    );
  });
  it('shows neutral recovery success and retains the email for retries', async () => {
    vi.mocked(forgotPassword).mockResolvedValue(
      'Jika email terdaftar, tautan pemulihan akan dikirim.',
    );
    open('/forgot-password');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), admin.email);
    await user.click(
      screen.getByRole('button', { name: 'Kirim tautan pemulihan' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Jika email terdaftar',
    );
    expect(screen.getByLabelText('Email')).toHaveValue(admin.email);
  });
  it('shows a clear warning when email recovery is not configured', async () => {
    vi.mocked(forgotPassword).mockRejectedValue(
      failure(
        503,
        'RECOVERY_UNAVAILABLE',
        'Pemulihan kata sandi melalui email belum tersedia. Silakan hubungi admin.',
      ),
    );
    open('/forgot-password');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), admin.email);
    await user.click(
      screen.getByRole('button', { name: 'Kirim tautan pemulihan' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pemulihan kata sandi melalui email belum tersedia. Silakan hubungi admin.',
    );
    expect(screen.getByLabelText('Email')).toHaveValue(admin.email);
    expect(screen.getByRole('main')).not.toHaveTextContent(
      'Jika email terdaftar',
    );
  });
  it('disables reset without a valid link and provides recovery navigation', () => {
    open('/reset-password');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tautan pemulihan tidak valid',
    );
    expect(
      screen.getByRole('button', { name: 'Simpan kata sandi' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('link', { name: 'Minta tautan pemulihan baru' }),
    ).toHaveAttribute('href', '/forgot-password');
  });
  it('removes reset tokens from the URL and submits only matching passwords', async () => {
    const token = 't'.repeat(43);
    vi.mocked(resetPassword).mockResolvedValue(
      'Kata sandi berhasil diatur ulang. Silakan masuk kembali.',
    );
    open(`/reset-password#token=${token}`);
    expect(window.location.hash).toBe('');
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText('Kata sandi baru', { exact: true }),
      'a new long password',
    );
    await user.type(
      screen.getByLabelText('Konfirmasi kata sandi baru', { exact: true }),
      'different password',
    );
    await user.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
    expect(
      screen.getByText('Konfirmasi kata sandi tidak cocok.'),
    ).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
    await user.clear(
      screen.getByLabelText('Konfirmasi kata sandi baru', { exact: true }),
    );
    await user.type(
      screen.getByLabelText('Konfirmasi kata sandi baru', { exact: true }),
      'a new long password',
    );
    await user.click(screen.getByRole('button', { name: 'Simpan kata sandi' }));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(resetPassword).toHaveBeenCalledWith(
      token,
      'a new long password',
      'a new long password',
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kata sandi berhasil diatur ulang',
    );
  });
  it('changes the password inside AdminLayout and returns to login', async () => {
    session.status = 'authenticated';
    session.user = admin;
    vi.mocked(changePassword).mockImplementation(async () => {
      session.status = 'anonymous';
      session.user = null;
      return 'Kata sandi berhasil diubah. Silakan masuk kembali.';
    });
    open('/settings/password');
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText('Kata sandi saat ini', { exact: true }),
      'old password',
    );
    await user.type(
      screen.getByLabelText('Kata sandi baru', { exact: true }),
      'a new long password',
    );
    await user.type(
      screen.getByLabelText('Konfirmasi kata sandi baru', { exact: true }),
      'a new long password',
    );
    await user.click(screen.getByRole('button', { name: 'Ubah kata sandi' }));
    expect(
      await screen.findByRole('heading', { name: 'Masuk admin' }),
    ).toBeInTheDocument();
    expect(changePassword).toHaveBeenCalledWith(
      'old password',
      'a new long password',
      'a new long password',
    );
  });
  it('logs out and shows confirmation on login', async () => {
    session.status = 'authenticated';
    session.user = admin;
    vi.mocked(signOut).mockImplementation(async () => {
      session.status = 'anonymous';
      session.user = null;
      return 'Berhasil keluar.';
    });
    open('/dashboard');
    await userEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    expect(
      await screen.findByRole('heading', { name: 'Masuk admin' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Berhasil keluar.');
  });
});
