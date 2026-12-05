import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCurlSnippet,
  buildFetchSnippet,
  type DeveloperDocsPayload,
} from '../src/api/developer';
import { DeveloperPage } from '../src/pages/developer-page';

const developerApi = vi.hoisted(() => ({
  getDeveloperSession: vi.fn(),
  unlockDeveloperPortal: vi.fn(),
  logoutDeveloperPortal: vi.fn(),
  logoutAdminForPlayground: vi.fn(),
  getDeveloperDocs: vi.fn(),
  executePlaygroundRequest: vi.fn(),
  loginAdminForPlayground: vi.fn(),
}));

vi.mock('../src/api/developer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/developer')>();
  return {
    ...actual,
    getDeveloperSession: developerApi.getDeveloperSession,
    unlockDeveloperPortal: developerApi.unlockDeveloperPortal,
    logoutDeveloperPortal: developerApi.logoutDeveloperPortal,
    logoutAdminForPlayground: developerApi.logoutAdminForPlayground,
    getDeveloperDocs: developerApi.getDeveloperDocs,
    executePlaygroundRequest: developerApi.executePlaygroundRequest,
    loginAdminForPlayground: developerApi.loginAdminForPlayground,
  };
});

const SAMPLE_DOCS: DeveloperDocsPayload = {
  title: 'Usaha Gurame API & Developer Reference',
  version: '1.0.0',
  basePath: '/api/v1',
  guides: [
    {
      slug: 'architecture-and-auth',
      title: 'Architecture & Auth Model',
      summary: 'Subdomain routing and JWT + CSRF model.',
      sections: [
        {
          heading: 'Subdomain Topology',
          paragraphs: [
            'Caddy routes developer.<domain> to web:80 and /api/* to api:3000.',
          ],
        },
      ],
    },
  ],
  endpoints: [
    {
      id: 'system-health',
      tag: 'System',
      method: 'GET',
      path: '/health',
      summary: 'API health check',
      description: 'Checks API liveness.',
      auth: 'public',
      requiresCsrf: false,
      pathParams: [],
      queryParams: [],
      responses: [
        {
          status: 200,
          description: 'Healthy.',
          contentType: 'application/json',
          example: { data: { status: 'ok' } },
        },
      ],
      errorCodes: [],
    },
    {
      id: 'admin-product-get',
      tag: 'Admin Product',
      method: 'GET',
      path: '/admin/product',
      summary: 'Get admin product & store settings',
      description: 'Reads full admin product configuration.',
      auth: 'admin',
      requiresCsrf: false,
      pathParams: [],
      queryParams: [],
      responses: [
        {
          status: 200,
          description: 'Admin product.',
          contentType: 'application/json',
          example: { data: { product: { slug: 'gurame-segar' } } },
        },
      ],
      errorCodes: [],
    },
  ],
};

function renderDeveloperRoute(initialEntry = '/developer') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/developer"
          element={<DeveloperPage basePath="/developer" />}
        />
        <Route
          path="/developer/guides/:guideSlug"
          element={<DeveloperPage basePath="/developer" />}
        />
        <Route
          path="/developer/endpoints/:endpointId"
          element={<DeveloperPage basePath="/developer" />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DeveloperPage', () => {
  it('prompts for access key when locked and renders docs after unlocking', async () => {
    const user = userEvent.setup();
    developerApi.getDeveloperSession.mockResolvedValue({
      unlocked: false,
      gateEnabled: true,
    });
    developerApi.unlockDeveloperPortal.mockResolvedValue({
      unlocked: true,
      gateEnabled: true,
    });
    developerApi.getDeveloperDocs.mockResolvedValue(SAMPLE_DOCS);

    renderDeveloperRoute();

    expect(
      await screen.findByRole('heading', { name: 'Unlock API Documentation' }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Developer access key'),
      'super-secret-dev-key',
    );
    await user.click(
      screen.getByRole('button', { name: 'Unlock Developer Portal' }),
    );

    await waitFor(() => {
      expect(developerApi.unlockDeveloperPortal).toHaveBeenCalledWith(
        'super-secret-dev-key',
      );
    });
    expect(
      await screen.findByRole('heading', { name: 'API health check' }),
    ).toBeInTheDocument();
  });

  it('switches between guides and endpoints and executes live requests with auth token', async () => {
    const user = userEvent.setup();
    developerApi.getDeveloperSession.mockResolvedValue({
      unlocked: true,
      gateEnabled: false,
    });
    developerApi.getDeveloperDocs.mockResolvedValue(SAMPLE_DOCS);
    developerApi.executePlaygroundRequest.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      durationMs: 14,
      headers: { 'content-type': 'application/json' },
      contentType: 'application/json',
      bodyText: JSON.stringify({ data: { status: 'ok' } }, null, 2),
      ok: true,
    });

    renderDeveloperRoute();

    expect(
      await screen.findByRole('heading', { name: 'API health check' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send Request' }));

    await waitFor(() => {
      expect(developerApi.executePlaygroundRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'GET',
          url: 'http://localhost:3000/api/v1/health',
          requiresCsrf: false,
          bearerToken: '',
          bodyData: undefined,
        }),
      );
    });

    expect(
      await screen.findByLabelText('Live API response body'),
    ).toHaveTextContent('"status": "ok"');

    // Switch to guide view
    await user.click(
      screen.getByRole('button', { name: /Architecture & Auth Model/i }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Subdomain Topology' }),
    ).toBeInTheDocument();

    // Open Auth modal and apply manual Bearer token, then run admin endpoint
    await user.click(screen.getByRole('button', { name: /Authorize/i }));
    await user.type(
      screen.getByLabelText('Or paste Bearer JWT manually'),
      'jwt-test-token',
    );
    await user.click(screen.getByRole('button', { name: 'Apply Token' }));

    await user.click(screen.getByRole('button', { name: /\/admin\/product/i }));
    expect(
      await screen.findByRole('heading', {
        name: 'Get admin product & store settings',
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send Request' }));

    await waitFor(() => {
      expect(developerApi.executePlaygroundRequest).toHaveBeenLastCalledWith(
        expect.objectContaining({
          method: 'GET',
          url: 'http://localhost:3000/api/v1/admin/product',
          requiresCsrf: false,
          bearerToken: 'jwt-test-token',
          bodyData: undefined,
        }),
      );
    });
  });

  it('toggles the mobile navigation drawer cleanly', async () => {
    const user = userEvent.setup();
    developerApi.getDeveloperSession.mockResolvedValue({
      unlocked: true,
      gateEnabled: false,
    });
    developerApi.getDeveloperDocs.mockResolvedValue(SAMPLE_DOCS);

    renderDeveloperRoute();

    const toggleButton = await screen.findByRole('button', {
      name: 'Toggle documentation menu',
    });
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true');

    await user.click(
      screen.getByRole('button', { name: 'Close navigation menu' }),
    );
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders not-found message for unknown routes and revokes admin session on lock', async () => {
    const user = userEvent.setup();
    developerApi.getDeveloperSession.mockResolvedValue({
      unlocked: true,
      gateEnabled: true,
    });
    developerApi.getDeveloperDocs.mockResolvedValue(SAMPLE_DOCS);
    developerApi.logoutDeveloperPortal.mockResolvedValue(undefined);
    developerApi.logoutAdminForPlayground.mockResolvedValue(undefined);

    renderDeveloperRoute('/developer/endpoints/missing-endpoint');

    expect(
      await screen.findByRole('heading', {
        name: 'Documentation item not found',
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Authorize/i }));
    await user.type(
      screen.getByLabelText('Or paste Bearer JWT manually'),
      'jwt-to-clear',
    );
    await user.click(screen.getByRole('button', { name: 'Apply Token' }));

    await user.click(
      screen.getByRole('button', { name: 'Lock developer portal' }),
    );
    await waitFor(() => {
      expect(developerApi.logoutDeveloperPortal).toHaveBeenCalledTimes(1);
      expect(developerApi.logoutAdminForPlayground).toHaveBeenCalledTimes(1);
    });
  });

  it('generates valid fetch and escaped curl snippets', () => {
    const fetchCode = buildFetchSnippet({
      method: 'POST',
      url: 'https://api.example.com/api/v1/auth/login',
      requiresCsrf: true,
      includeBearer: false,
      bearerToken: '',
      bodyText: '{\n  "notes": "Jum\'at"\n}',
    });
    expect(fetchCode).toContain('headers: {');
    expect(fetchCode).toContain('},\n  body: JSON.stringify(');

    const curlCode = buildCurlSnippet({
      method: 'POST',
      url: 'https://api.example.com/api/v1/auth/login',
      requiresCsrf: true,
      includeBearer: false,
      bearerToken: '',
      bodyText: '{"notes":"Jum\'at"}',
    });
    expect(curlCode).toContain("-d '{\"notes\":\"Jum'\\''at\"}'");
  });
});
