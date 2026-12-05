import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '../src/api/auth';
import App from '../src/app';
import { resolveAppMode } from '../src/lib/app-mode';

const session = vi.hoisted(
  () => ({ status: 'anonymous', user: null, notice: null }) as SessionSnapshot,
);

vi.mock('../src/hooks/use-auth', () => ({ useAuth: () => session }));
vi.mock('../src/api/health', () => ({
  getHealth: vi.fn().mockResolvedValue(undefined),
}));

beforeEach(() => {
  session.status = 'anonymous';
  session.user = null;
  session.notice = null;
  window.history.pushState({}, '', '/');
});

describe('host-based app mode', () => {
  it('resolves all, admin, developer, and customer modes from hostname', () => {
    expect(resolveAppMode('', 'usahagurame.example', '')).toBe('all');
    expect(resolveAppMode(undefined, 'localhost', undefined)).toBe('all');
    expect(
      resolveAppMode(
        'admin.usahagurame.example',
        'ADMIN.usahagurame.example',
        'developer.usahagurame.example',
      ),
    ).toBe('admin');
    expect(
      resolveAppMode(
        'admin.usahagurame.example',
        'DEVELOPER.usahagurame.example',
        'developer.usahagurame.example',
      ),
    ).toBe('developer');
    expect(
      resolveAppMode(
        'admin.usahagurame.example',
        'usahagurame.example',
        'developer.usahagurame.example',
      ),
    ).toBe('customer');
  });

  it('hides admin and developer routes in customer mode', () => {
    render(<App mode="customer" />);
    expect(
      screen.queryByRole('link', { name: 'Masuk admin' }),
    ).not.toBeInTheDocument();

    window.history.pushState({}, '', '/login');
    render(<App mode="customer" />);
    expect(screen.getByText('Halaman tidak ditemukan')).toBeInTheDocument();

    window.history.pushState({}, '', '/developer');
    render(<App mode="customer" />);
    expect(
      screen.getAllByText('Halaman tidak ditemukan').length,
    ).toBeGreaterThan(0);
  });

  it('hides developer routes in admin mode and redirects root to login', () => {
    render(<App mode="admin" />);
    expect(
      screen.getByRole('heading', { name: 'Masuk admin' }),
    ).toBeInTheDocument();

    window.history.pushState({}, '', '/developer');
    render(<App mode="admin" />);
    expect(screen.getByText('Halaman tidak ditemukan')).toBeInTheDocument();
  });

  it('renders developer portal at root and hides admin routes in developer mode', async () => {
    window.history.pushState({}, '', '/login');
    render(<App mode="developer" />);
    expect(screen.getByText('Halaman tidak ditemukan')).toBeInTheDocument();

    window.history.pushState({}, '', '/');
    render(<App mode="developer" />);
    expect(
      await screen.findByText(/loading developer portal/i),
    ).toBeInTheDocument();
  });
});
