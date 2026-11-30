import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getHealth } from '../src/api/health';
import App from '../src/app';
import { StatusPage } from '../src/pages/status-page';

vi.mock('../src/api/health', () => ({ getHealth: vi.fn() }));
const health = vi.mocked(getHealth);

beforeEach(() => {
  health.mockReset();
});

describe('connection status page', () => {
  it('is served at /status now that the storefront owns /', async () => {
    health.mockResolvedValue(undefined);
    window.history.replaceState(null, '', '/status');
    render(<App />);
    expect(
      screen.getByRole('heading', { name: 'A fresh start.' }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'connected and ready',
      ),
    );
  });

  it('shows loading while a request is pending', () => {
    health.mockReturnValue(new Promise(() => {}));
    render(<StatusPage />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking the API connection',
    );
  });

  it('shows a successful connection', async () => {
    health.mockResolvedValue(undefined);
    render(<StatusPage />);
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'connected and ready',
      ),
    );
  });

  it('shows failure, then loading and success when retrying', async () => {
    health.mockRejectedValueOnce(new Error('Network Error'));
    let resolveRetry!: () => void;
    health.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveRetry = resolve;
        }),
    );
    const user = userEvent.setup();
    render(<StatusPage />);
    await user.click(
      await screen.findByRole('button', { name: 'Retry connection' }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Checking the API connection',
    );
    resolveRetry();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'connected and ready',
      ),
    );
    expect(health).toHaveBeenCalledTimes(2);
  });

  it('cancels the request when unmounted', () => {
    health.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<StatusPage />);
    const signal = health.mock.calls[0]![0];
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it('ignores a cancelled request rejection', async () => {
    let rejectRequest!: (error: Error) => void;
    health.mockReturnValue(
      new Promise<void>((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );
    const { unmount } = render(<StatusPage />);
    unmount();
    rejectRequest(new Error('cancelled'));
    await Promise.resolve();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
