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
  it('resolves all, admin, and customer modes from hostname', () => {
    expect(resolveAppMode('', 'usahagurame.example')).toBe('all');
    expect(resolveAppMode(undefined, 'localhost')).toBe('all');
    expect(
      resolveAppMode('admin.usahagurame.example', 'ADMIN.usahagurame.example'),
    ).toBe('admin');
    expect(
      resolveAppMode('admin.usahagurame.example', 'usahagurame.example'),
    ).toBe('customer');
  });

  it('hides admin link and returns 404 for admin routes in customer mode', () => {
    render(<App mode="customer" />);
    expect(
      screen.queryByRole('link', { name: 'Masuk admin' }),
    ).not.toBeInTheDocument();

    window.history.pushState({}, '', '/login');
    render(<App mode="customer" />);
    expect(screen.getByText('Halaman tidak ditemukan')).toBeInTheDocument();
  });

  it('redirects root to login for anonymous visitors in admin mode', () => {
    render(<App mode="admin" />);
    expect(
      screen.getByRole('heading', { name: 'Masuk admin' }),
    ).toBeInTheDocument();
  });
});
