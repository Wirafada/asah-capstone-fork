export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export type EndpointAuthType = 'public' | 'admin' | 'cookie';

export interface ApiFieldDoc {
  name: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'nullable-string';
  required: boolean;
  description: string;
  constraints?: string;
  example?: string | number | boolean | null;
}

export interface ApiResponseDoc {
  status: number;
  description: string;
  contentType: 'application/json' | 'text/csv';
  example: unknown;
}

export interface ApiErrorDoc {
  status: number;
  code: string;
  description: string;
}

export interface ApiEndpointDoc {
  id: string;
  tag: string;
  method: HttpMethod;
  path: string;
  summary: string;
  description: string;
  auth: EndpointAuthType;
  requiresCsrf: boolean;
  pathParams: ApiFieldDoc[];
  queryParams: ApiFieldDoc[];
  requestBody?: {
    description: string;
    fields: ApiFieldDoc[];
    example: Record<string, unknown>;
  };
  responses: ApiResponseDoc[];
  errorCodes: ApiErrorDoc[];
}

export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  codeBlock?: {
    language: string;
    title?: string;
    code: string;
  };
  callout?: {
    tone: 'info' | 'warning';
    title: string;
    body: string;
  };
}

export interface ProjectGuideDoc {
  slug: string;
  title: string;
  summary: string;
  sections: GuideSection[];
}

export interface DeveloperDocsPayload {
  title: string;
  version: string;
  basePath: string;
  guides: ProjectGuideDoc[];
  endpoints: ApiEndpointDoc[];
}

export const PROJECT_GUIDES: ProjectGuideDoc[] = [
  {
    slug: 'architecture-and-auth',
    title: 'Architecture & Auth Model',
    summary:
      'Subdomain routing, Express 5 + PostgreSQL API layering, JWT + rotating refresh cookies, and CSRF protection.',
    sections: [
      {
        heading: 'Monorepo & Subdomain Topology',
        paragraphs: [
          'The platform runs as an npm workspaces monorepo with @fullstack/api (Express 5 + PostgreSQL) and @fullstack/web (React 19 + Vite + Tailwind CSS v4).',
          'In production, Caddy terminates HTTPS and routes /api/* same-origin to api:3000 across every frontend subdomain while serving the React SPA from web:80.',
        ],
        table: {
          headers: ['Hostname', 'App Mode', 'Purpose'],
          rows: [
            [
              'APP_DOMAIN (example.com)',
              'customer',
              'Public Gurame storefront, weight/price calculator, and WhatsApp order launcher.',
            ],
            [
              'ADMIN_DOMAIN (admin.example.com)',
              'admin',
              'Pond-side admin portal for product settings, inventory, harvests, transactions, and KPI dashboard.',
            ],
            [
              'DEVELOPER_DOMAIN (developer.example.com)',
              'developer',
              'Access-key protected API documentation, project guides, and live request runner.',
            ],
            [
              'API_DOMAIN (api.example.com)',
              'api',
              'Direct Express 5 API origin (/api/v1/*) with strict CORS allowlist.',
            ],
          ],
        },
      },
      {
        heading: 'Authentication & CSRF Protection',
        paragraphs: [
          'Admin sessions use short-lived HS256 Bearer JWT access tokens (15 minutes) held in memory, paired with a rotating HttpOnly refresh token cookie (admin_refresh, scoped to /api/v1/auth, 7 days).',
          'All mutating endpoints (POST, PUT, DELETE) on /api/v1/auth/* and /api/v1/admin/* enforce X-CSRF-Protection: 1 alongside Origin allowlist verification.',
        ],
        callout: {
          tone: 'warning',
          title: 'Testing Admin Endpoints in the Playground',
          body: 'Use the Auth panel in the top bar to sign in with admin credentials or paste an existing Bearer JWT. The playground keeps tokens in memory only and automatically attaches Authorization and X-CSRF-Protection: 1 headers.',
        },
      },
      {
        heading: 'Uniform Response Envelopes',
        paragraphs: [
          'Every JSON response wraps success payloads inside { "data": ... } and errors inside { "error": { "code", "message", "details"?, "meta"? } }. CSV export endpoints stream UTF-8 text/csv with formula-injection protection.',
        ],
        codeBlock: {
          language: 'json',
          title: 'Standard Error Envelope',
          code: JSON.stringify(
            {
              error: {
                code: 'VALIDATION_ERROR',
                message: 'Data yang dikirim tidak valid.',
                details: [
                  {
                    path: 'weightKg',
                    message: 'Berat (kg) tidak boleh kurang dari 0.01.',
                  },
                ],
              },
            },
            null,
            2,
          ),
        },
      },
    ],
  },
  {
    slug: 'domain-and-business-rules',
    title: 'Domain & Business Rules',
    summary:
      'How pond harvests, sellable inventory ledger, and off-site sales transactions stay strictly separated.',
    sections: [
      {
        heading: 'Three-Module Operational Boundary',
        paragraphs: [
          'Usaha Gurame separates pond harvest logs from sellable stock and sales records so operational notes never corrupt financial or inventory balances.',
        ],
        bullets: [
          'Pond Harvests (/admin/harvests): Operational records of fish harvested from ponds. Editing or deleting a harvest note never alters sellable stock.',
          'Sellable Inventory (/admin/inventory/movements): Append-only ledger tracking restock (+), mortality (-), correction (+/-), sale (-), and void_reversal (+). Product stock balances update atomically under PostgreSQL row locking.',
          'Sales Transactions (/admin/transactions): Off-site sale records (pickup_at_store, cod, deliver). Creating a transaction atomically deducts sellable stock; voiding a completed transaction atomically restores stock via a void_reversal movement.',
        ],
      },
      {
        heading: 'Calendar, Timezone & Unit Conventions',
        paragraphs: [
          'All business dates (harvestDate, transactionDate, and dashboard reporting buckets) operate in Asia/Jakarta (WIB, UTC+7) using YYYY-MM-DD strings and reject future dates.',
          'Weights are stored and validated up to 2 decimal places in kilograms (kg), fish counts are whole integers (ekor), and prices/revenues are whole Indonesian Rupiah (IDR) integers.',
        ],
      },
    ],
  },
  {
    slug: 'quickstart-and-environments',
    title: 'Quickstart & Environments',
    summary:
      'Local development commands, environment variables, and production deployment notes.',
    sections: [
      {
        heading: 'Local Development Workflow',
        paragraphs: [
          'In local development without VITE_ADMIN_HOST or VITE_DEVELOPER_HOST set, the web app runs in "all" mode—exposing the storefront (/), admin dashboard (/dashboard), and developer portal (/developer) on localhost:5173.',
        ],
        codeBlock: {
          language: 'sh',
          title: 'Bootstrap & Run Locally',
          code: [
            'npm install',
            'npm run db:migrate:up',
            'npm run db:seed:admin',
            'npm run db:seed:product',
            'npm run dev',
          ].join('\n'),
        },
      },
      {
        heading: 'Environment Variables for Developer Subdomain',
        paragraphs: [
          'Set these variables in deploy/.env (production) or apps/api/.env + apps/web/.env when enabling the dedicated developer.<domain> host.',
        ],
        table: {
          headers: ['Variable', 'Workspace', 'Description'],
          rows: [
            [
              'DEVELOPER_DOMAIN',
              'deploy/caddy',
              'Public hostname served by Caddy (e.g. developer.example.com).',
            ],
            [
              'VITE_DEVELOPER_HOST',
              'apps/web',
              'Hostname checked at runtime to activate developer mode at /.',
            ],
            [
              'DEVELOPER_ORIGIN',
              'apps/api',
              'Allowed HTTPS origin added to CORS and CSRF origin checks.',
            ],
            [
              'DEVELOPER_ACCESS_KEY',
              'apps/api',
              'Shared secret (min 12 chars) verified on POST /api/v1/developer/auth.',
            ],
          ],
        },
      },
    ],
  },
];

export const API_ENDPOINTS: ApiEndpointDoc[] = [
  {
    id: 'system-health',
    tag: 'System',
    method: 'GET',
    path: '/health',
    summary: 'API health check',
    description:
      'Verifies that the Express API process is running and able to respond to HTTP probes.',
    auth: 'public',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Service is healthy.',
        contentType: 'application/json',
        example: { data: { status: 'ok' } },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'product-public-get',
    tag: 'Public Storefront',
    method: 'GET',
    path: '/product',
    summary: 'Get public Gurame storefront product',
    description:
      'Returns the active Gurame product pricing, live sellable stock availability, store address, operating hours, and normalized WhatsApp contact details.',
    auth: 'public',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Public product snapshot.',
        contentType: 'application/json',
        example: {
          data: {
            product: {
              slug: 'gurame-segar',
              name: 'Ikan Gurame Segar',
              description: 'Gurame segar langsung dari kolam budidaya.',
              pricePerKgIdr: 48000,
              avgFishPerKg: 2,
              minOrderKg: 1,
              availableWeightKg: 42.5,
              availableFishCount: 85,
              availabilityStatus: 'available',
              imageUrl: null,
              whatsappNumber: '6281234567890',
              storeAddress: 'Jl. Kolam Raya No. 12, Bogor',
              operatingHours: '07.00 - 17.00 WIB',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'PRODUCT_NOT_FOUND',
        description: 'Default product record has not been seeded yet.',
      },
    ],
  },
  {
    id: 'auth-login',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/login',
    summary: 'Sign in as admin',
    description:
      'Authenticates an admin user by email and password, returning a 15-minute Bearer access token and setting an HttpOnly rotating refresh cookie (admin_refresh).',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Admin credentials.',
      fields: [
        {
          name: 'email',
          type: 'string',
          required: true,
          description: 'Admin email address (trimmed and lowercased).',
          constraints: 'Valid email, max 254 chars',
          example: 'admin@example.com',
        },
        {
          name: 'password',
          type: 'string',
          required: true,
          description: 'Admin account password.',
          constraints: 'Max 512 chars',
          example: 'your-admin-password',
        },
      ],
      example: {
        email: 'admin@example.com',
        password: 'your-admin-password',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Authenticated session with Bearer access token.',
        contentType: 'application/json',
        example: {
          data: {
            accessToken: '<jwt-access-token>',
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
            message: 'Berhasil masuk.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'INVALID_CREDENTIALS',
        description: 'Email or password is incorrect.',
      },
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
      {
        status: 429,
        code: 'RATE_LIMITED',
        description: 'Login rate limit exceeded.',
      },
    ],
  },
  {
    id: 'auth-refresh',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/refresh',
    summary: 'Rotate refresh cookie and issue new access token',
    description:
      'Reads the HttpOnly admin_refresh cookie, rotates the refresh session in PostgreSQL, and returns a fresh Bearer access token.',
    auth: 'cookie',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Session refreshed.',
        contentType: 'application/json',
        example: {
          data: {
            accessToken: '<new-jwt-access-token>',
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
            message: 'Sesi diperbarui.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing, expired, or revoked refresh cookie.',
      },
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
    ],
  },
  {
    id: 'auth-logout',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/logout',
    summary: 'Revoke refresh session and clear cookie',
    description:
      'Revokes the active refresh token session if present and clears the admin_refresh cookie.',
    auth: 'cookie',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Logged out.',
        contentType: 'application/json',
        example: { data: { message: 'Berhasil keluar.' } },
      },
    ],
    errorCodes: [
      {
        status: 403,
        code: 'FORBIDDEN_ORIGIN',
        description:
          'Missing X-CSRF-Protection: 1 header or disallowed Origin.',
      },
    ],
  },
  {
    id: 'auth-me',
    tag: 'Authentication',
    method: 'GET',
    path: '/auth/me',
    summary: 'Get authenticated admin profile',
    description:
      'Validates the Bearer JWT access token and returns the currently signed-in user profile.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Authenticated user.',
        contentType: 'application/json',
        example: {
          data: {
            user: {
              id: '550e8400-e29b-41d4-a716-446655440000',
              name: 'Admin Usaha Gurame',
              email: 'admin@example.com',
              role: 'admin',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing or invalid Bearer JWT.',
      },
    ],
  },
  {
    id: 'auth-change-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/change-password',
    summary: 'Change admin password',
    description:
      'Verifies currentPassword, updates the password hash (Argon2id), revokes all active sessions, and clears the refresh cookie.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Current and new password fields.',
      fields: [
        {
          name: 'currentPassword',
          type: 'string',
          required: true,
          description: 'Existing admin password.',
          constraints: 'Max 512 chars',
          example: 'old-admin-password',
        },
        {
          name: 'newPassword',
          type: 'string',
          required: true,
          description: 'New admin password.',
          constraints: '15-128 chars',
          example: 'new-strong-password-15',
        },
        {
          name: 'confirmPassword',
          type: 'string',
          required: true,
          description: 'Must match newPassword.',
          constraints: 'Matches newPassword',
          example: 'new-strong-password-15',
        },
      ],
      example: {
        currentPassword: 'old-admin-password',
        newPassword: 'new-strong-password-15',
        confirmPassword: 'new-strong-password-15',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Password changed.',
        contentType: 'application/json',
        example: {
          data: {
            message: 'Kata sandi berhasil diubah. Silakan masuk kembali.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Password policy or confirmation mismatch.',
      },
      {
        status: 401,
        code: 'INVALID_CREDENTIALS',
        description: 'currentPassword does not match.',
      },
    ],
  },
  {
    id: 'auth-forgot-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/forgot-password',
    summary: 'Request password recovery email',
    description:
      'Queues an email password-reset link when SMTP is configured. Always returns 202 with a uniform acknowledgement to prevent account enumeration.',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Registered admin email.',
      fields: [
        {
          name: 'email',
          type: 'string',
          required: true,
          description: 'Admin email address.',
          constraints: 'Valid email, max 254 chars',
          example: 'admin@example.com',
        },
      ],
      example: { email: 'admin@example.com' },
    },
    responses: [
      {
        status: 202,
        description: 'Recovery request accepted.',
        contentType: 'application/json',
        example: {
          data: {
            message:
              'Jika email terdaftar, tautan pemulihan akan dikirim. Periksa kotak masuk dan folder spam Anda.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 503,
        code: 'RECOVERY_UNAVAILABLE',
        description: 'SMTP settings are not configured on the server.',
      },
    ],
  },
  {
    id: 'auth-reset-password',
    tag: 'Authentication',
    method: 'POST',
    path: '/auth/reset-password',
    summary: 'Reset password using recovery token',
    description:
      'Consumes a 43-character base64url password reset token and sets a new admin password.',
    auth: 'public',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Recovery token and new password.',
      fields: [
        {
          name: 'token',
          type: 'string',
          required: true,
          description: '43-char recovery token from reset email.',
          constraints: '^[A-Za-z0-9_-]{43}$',
          example: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        },
        {
          name: 'newPassword',
          type: 'string',
          required: true,
          description: 'New admin password.',
          constraints: '15-128 chars',
          example: 'new-strong-password-15',
        },
        {
          name: 'confirmPassword',
          type: 'string',
          required: true,
          description: 'Must match newPassword.',
          constraints: 'Matches newPassword',
          example: 'new-strong-password-15',
        },
      ],
      example: {
        token: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        newPassword: 'new-strong-password-15',
        confirmPassword: 'new-strong-password-15',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Password reset completed.',
        contentType: 'application/json',
        example: {
          data: {
            message: 'Kata sandi berhasil diatur ulang. Silakan masuk.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'INVALID_RESET_TOKEN',
        description: 'Token is expired, already used, or invalid.',
      },
    ],
  },
  {
    id: 'admin-product-get',
    tag: 'Admin Product',
    method: 'GET',
    path: '/admin/product',
    summary: 'Get admin product & store settings',
    description:
      'Returns full product configuration including lowStockThresholdKg and current sellable stock totals.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Admin product configuration.',
        contentType: 'application/json',
        example: {
          data: {
            product: {
              id: '550e8400-e29b-41d4-a716-446655440001',
              slug: 'gurame-segar',
              name: 'Ikan Gurame Segar',
              description: 'Gurame segar langsung dari kolam budidaya.',
              pricePerKgIdr: 48000,
              avgFishPerKg: 2,
              minOrderKg: 1,
              lowStockThresholdKg: 10,
              availableWeightKg: 42.5,
              availableFishCount: 85,
              imageUrl: null,
              whatsappNumber: '6281234567890',
              storeAddress: 'Jl. Kolam Raya No. 12, Bogor',
              operatingHours: '07.00 - 17.00 WIB',
            },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 401,
        code: 'UNAUTHENTICATED',
        description: 'Missing or expired admin Bearer JWT.',
      },
    ],
  },
  {
    id: 'admin-product-put',
    tag: 'Admin Product',
    method: 'PUT',
    path: '/admin/product',
    summary: 'Update product & store settings',
    description:
      'Updates pricing, average fish per kg, minimum order, low stock threshold, WhatsApp number, and store details. Stock quantities are managed separately via the inventory ledger.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Full product settings payload.',
      fields: [
        {
          name: 'name',
          type: 'string',
          required: true,
          description: 'Display product name.',
          constraints: '1-120 chars',
          example: 'Ikan Gurame Segar',
        },
        {
          name: 'description',
          type: 'string',
          required: true,
          description: 'Storefront description (empty string allowed).',
          constraints: '0-2000 chars',
          example: 'Gurame segar langsung dari kolam budidaya.',
        },
        {
          name: 'pricePerKgIdr',
          type: 'integer',
          required: true,
          description: 'Price per kg in IDR.',
          constraints: 'Positive integer',
          example: 48000,
        },
        {
          name: 'avgFishPerKg',
          type: 'number',
          required: true,
          description: 'Estimated fish headcount per kg.',
          constraints: '0.01 - 999.99 (max 2 decimals)',
          example: 2,
        },
        {
          name: 'minOrderKg',
          type: 'number',
          required: true,
          description: 'Minimum storefront order weight.',
          constraints: '0.01 - 9999.99 (max 2 decimals)',
          example: 1,
        },
        {
          name: 'lowStockThresholdKg',
          type: 'number',
          required: true,
          description: 'Threshold below which stock shows low-stock status.',
          constraints: '0 - 99999999.99 (max 2 decimals)',
          example: 10,
        },
        {
          name: 'imageUrl',
          type: 'nullable-string',
          required: true,
          description: 'Optional HTTP(S) image URL or null.',
          constraints: 'HTTP/HTTPS URI max 2048 chars or null',
          example: null,
        },
        {
          name: 'whatsappNumber',
          type: 'string',
          required: true,
          description: 'Indonesian WhatsApp number (08... or 628...).',
          constraints: 'Normalized to 62...',
          example: '6281234567890',
        },
        {
          name: 'storeAddress',
          type: 'string',
          required: true,
          description: 'Store pickup address.',
          constraints: '0-500 chars',
          example: 'Jl. Kolam Raya No. 12, Bogor',
        },
        {
          name: 'operatingHours',
          type: 'string',
          required: true,
          description: 'Store operating hours text.',
          constraints: '0-200 chars',
          example: '07.00 - 17.00 WIB',
        },
      ],
      example: {
        name: 'Ikan Gurame Segar',
        description: 'Gurame segar langsung dari kolam budidaya.',
        pricePerKgIdr: 48000,
        avgFishPerKg: 2,
        minOrderKg: 1,
        lowStockThresholdKg: 10,
        imageUrl: null,
        whatsappNumber: '6281234567890',
        storeAddress: 'Jl. Kolam Raya No. 12, Bogor',
        operatingHours: '07.00 - 17.00 WIB',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Updated product settings.',
        contentType: 'application/json',
        example: {
          data: {
            product: {
              slug: 'gurame-segar',
              name: 'Ikan Gurame Segar',
              pricePerKgIdr: 48000,
            },
            message: 'Pengaturan produk dan toko berhasil disimpan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Invalid field values or malformed WhatsApp number.',
      },
    ],
  },
  {
    id: 'admin-inventory-list',
    tag: 'Admin Inventory',
    method: 'GET',
    path: '/admin/inventory/movements',
    summary: 'List inventory ledger movements',
    description:
      'Returns paginated stock ledger entries filtered optionally by reason and Jakarta calendar date range.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'reason',
        type: 'string',
        required: false,
        description:
          'Filter by movement reason: restock | mortality | correction | sale | void_reversal.',
        example: 'restock',
      },
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date in YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date in YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'page',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Items per page (1-100, default 20).',
        example: 20,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Paginated movement history.',
        contentType: 'application/json',
        example: {
          data: {
            movements: [],
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Invalid date range or filter parameter.',
      },
    ],
  },
  {
    id: 'admin-inventory-create',
    tag: 'Admin Inventory',
    method: 'POST',
    path: '/admin/inventory/movements',
    summary: 'Record manual stock movement',
    description:
      'Atomically records a restock (+), mortality (-), or correction (+/-) movement against sellable stock. Rejects adjustments that would make stock negative.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description:
        'Use weightKg & fishCount for restock/mortality, or signed deltaWeightKg & deltaFishCount (with required notes) for correction.',
      fields: [
        {
          name: 'reason',
          type: 'string',
          required: true,
          description: 'restock | mortality | correction',
          example: 'restock',
        },
        {
          name: 'weightKg',
          type: 'number',
          required: false,
          description: 'Required for restock or mortality (> 0).',
          constraints: '0.01 - 999999.99',
          example: 15.5,
        },
        {
          name: 'fishCount',
          type: 'integer',
          required: false,
          description: 'Required for restock or mortality (>= 1).',
          constraints: 'Positive integer',
          example: 30,
        },
        {
          name: 'deltaWeightKg',
          type: 'number',
          required: false,
          description: 'Signed delta for correction.',
          example: -0.5,
        },
        {
          name: 'deltaFishCount',
          type: 'integer',
          required: false,
          description: 'Signed delta for correction.',
          example: -1,
        },
        {
          name: 'notes',
          type: 'string',
          required: false,
          description:
            'Optional for restock/mortality; required for correction.',
          constraints: 'Max 500 chars',
          example: 'Restock dari panen Kolam A',
        },
      ],
      example: {
        reason: 'restock',
        weightKg: 15.5,
        fishCount: 30,
        notes: 'Restock dari panen Kolam A',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Stock movement recorded and product totals updated.',
        contentType: 'application/json',
        example: {
          data: {
            product: { availableWeightKg: 58, availableFishCount: 115 },
            movement: {
              id: '550e8400-e29b-41d4-a716-446655440010',
              reason: 'restock',
              deltaWeightKg: 15.5,
              deltaFishCount: 30,
            },
            message: 'Mutasi stok berhasil dicatat.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 409,
        code: 'INSUFFICIENT_STOCK',
        description:
          'Resulting sellable weight or fish count would be negative.',
      },
    ],
  },
  {
    id: 'admin-harvests-list',
    tag: 'Admin Harvests',
    method: 'GET',
    path: '/admin/harvests',
    summary: 'List pond harvest operational notes',
    description:
      'Returns paginated pond harvest records and aggregate period summary. Harvest logs are operational notes separate from sellable inventory.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date in YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date in YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'pondLocation',
        type: 'string',
        required: false,
        description: 'Filter by pond location substring.',
        example: 'Kolam A',
      },
      {
        name: 'page',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Page size (1-100, default 20).',
        example: 20,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Harvest records and period totals.',
        contentType: 'application/json',
        example: {
          data: {
            harvests: [],
            summary: { totalCount: 0, totalWeightKg: 0, totalFishCount: 0 },
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-harvests-create',
    tag: 'Admin Harvests',
    method: 'POST',
    path: '/admin/harvests',
    summary: 'Create pond harvest record',
    description:
      'Creates a pond harvest operational note for today or a past Jakarta date.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Harvest payload.',
      fields: [
        {
          name: 'harvestDate',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'fishCount',
          type: 'integer',
          required: true,
          description: 'Number of harvested fish (ekor).',
          example: 40,
        },
        {
          name: 'weightKg',
          type: 'number',
          required: true,
          description: 'Total harvested weight (kg).',
          example: 20.5,
        },
        {
          name: 'pondLocation',
          type: 'string',
          required: false,
          description: 'Pond identifier (e.g. Kolam A1).',
          example: 'Kolam A1',
        },
        {
          name: 'notes',
          type: 'string',
          required: false,
          description: 'Operational notes.',
          example: 'Panen pagi kualitas baik',
        },
      ],
      example: {
        harvestDate: '2026-12-05',
        fishCount: 40,
        weightKg: 20.5,
        pondLocation: 'Kolam A1',
        notes: 'Panen pagi kualitas baik',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Harvest created.',
        contentType: 'application/json',
        example: {
          data: {
            harvest: {
              id: '550e8400-e29b-41d4-a716-446655440020',
              harvestDate: '2026-12-05',
              fishCount: 40,
              weightKg: 20.5,
            },
            message: 'Catatan panen berhasil disimpan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Future date or invalid numeric field.',
      },
    ],
  },
  {
    id: 'admin-harvests-update',
    tag: 'Admin Harvests',
    method: 'PUT',
    path: '/admin/harvests/:id',
    summary: 'Update pond harvest record',
    description: 'Replaces fields on an existing pond harvest note by UUID.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Harvest UUID.',
        example: '550e8400-e29b-41d4-a716-446655440020',
      },
    ],
    queryParams: [],
    requestBody: {
      description: 'Updated harvest fields.',
      fields: [
        {
          name: 'harvestDate',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'fishCount',
          type: 'integer',
          required: true,
          description: 'Number of harvested fish (ekor).',
          example: 42,
        },
        {
          name: 'weightKg',
          type: 'number',
          required: true,
          description: 'Total harvested weight (kg).',
          example: 21.0,
        },
        {
          name: 'pondLocation',
          type: 'string',
          required: false,
          description: 'Pond identifier.',
          example: 'Kolam A1',
        },
        {
          name: 'notes',
          type: 'string',
          required: false,
          description: 'Operational notes.',
          example: 'Pembaruan timbangan',
        },
      ],
      example: {
        harvestDate: '2026-12-05',
        fishCount: 42,
        weightKg: 21.0,
        pondLocation: 'Kolam A1',
        notes: 'Pembaruan timbangan',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Harvest updated.',
        contentType: 'application/json',
        example: {
          data: {
            harvest: { id: '550e8400-e29b-41d4-a716-446655440020' },
            message: 'Catatan panen berhasil diperbarui.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'HARVEST_NOT_FOUND',
        description: 'Harvest record does not exist.',
      },
    ],
  },
  {
    id: 'admin-harvests-delete',
    tag: 'Admin Harvests',
    method: 'DELETE',
    path: '/admin/harvests/:id',
    summary: 'Delete pond harvest record',
    description:
      'Deletes a pond harvest operational note by UUID without touching sellable inventory.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Harvest UUID.',
        example: '550e8400-e29b-41d4-a716-446655440020',
      },
    ],
    queryParams: [],
    responses: [
      {
        status: 200,
        description: 'Harvest deleted.',
        contentType: 'application/json',
        example: {
          data: {
            deletedId: '550e8400-e29b-41d4-a716-446655440020',
            message: 'Catatan panen berhasil dihapus.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'HARVEST_NOT_FOUND',
        description: 'Harvest record does not exist.',
      },
    ],
  },
  {
    id: 'admin-transactions-list',
    tag: 'Admin Transactions',
    method: 'GET',
    path: '/admin/transactions',
    summary: 'List sales transactions',
    description:
      'Returns paginated sales transactions filtered by date range, pickupMethod, or status along with summary totals.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'pickupMethod',
        type: 'string',
        required: false,
        description: 'pickup_at_store | cod | deliver',
        example: 'pickup_at_store',
      },
      {
        name: 'status',
        type: 'string',
        required: false,
        description: 'completed | voided',
        example: 'completed',
      },
      {
        name: 'page',
        type: 'integer',
        required: false,
        description: 'Page number (default 1).',
        example: 1,
      },
      {
        name: 'limit',
        type: 'integer',
        required: false,
        description: 'Items per page (1-100, default 20).',
        example: 20,
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Transactions list and summary.',
        contentType: 'application/json',
        example: {
          data: {
            transactions: [],
            summary: {
              completedCount: 0,
              voidedCount: 0,
              totalRevenueIdr: 0,
              totalWeightKg: 0,
            },
            pagination: { page: 1, limit: 20, total: 0, totalPages: 1 },
          },
        },
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-transactions-create',
    tag: 'Admin Transactions',
    method: 'POST',
    path: '/admin/transactions',
    summary: 'Record sale transaction & deduct stock',
    description:
      'Creates a completed sale transaction and atomically deducts sellable stock via a sale inventory movement.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [],
    queryParams: [],
    requestBody: {
      description: 'Off-site sale transaction details.',
      fields: [
        {
          name: 'transactionDate',
          type: 'string',
          required: true,
          description: 'YYYY-MM-DD (today or past in Asia/Jakarta).',
          example: '2026-12-05',
        },
        {
          name: 'fishCount',
          type: 'integer',
          required: true,
          description: 'Fish sold (ekor).',
          example: 4,
        },
        {
          name: 'weightKg',
          type: 'number',
          required: true,
          description: 'Weight sold (kg).',
          example: 2.0,
        },
        {
          name: 'pricePerKgIdr',
          type: 'integer',
          required: true,
          description: 'Agreed price per kg in IDR.',
          example: 48000,
        },
        {
          name: 'pickupMethod',
          type: 'string',
          required: true,
          description: 'pickup_at_store | cod | deliver',
          example: 'pickup_at_store',
        },
        {
          name: 'buyerName',
          type: 'string',
          required: false,
          description: 'Optional buyer name (max 120 chars).',
          example: 'Budi Santoso',
        },
        {
          name: 'notes',
          type: 'string',
          required: false,
          description: 'Optional transaction notes.',
          example: 'Pembayaran tunai',
        },
      ],
      example: {
        transactionDate: '2026-12-05',
        fishCount: 4,
        weightKg: 2.0,
        pricePerKgIdr: 48000,
        pickupMethod: 'pickup_at_store',
        buyerName: 'Budi Santoso',
        notes: 'Pembayaran tunai',
      },
    },
    responses: [
      {
        status: 201,
        description: 'Sale recorded and stock deducted.',
        contentType: 'application/json',
        example: {
          data: {
            transaction: {
              id: '550e8400-e29b-41d4-a716-446655440030',
              status: 'completed',
              totalPriceIdr: 96000,
            },
            product: { availableWeightKg: 40.5, availableFishCount: 81 },
            movement: { reason: 'sale', deltaWeightKg: -2.0 },
            message: 'Transaksi penjualan berhasil dicatat.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 409,
        code: 'INSUFFICIENT_STOCK',
        description: 'Requested weight or fishCount exceeds sellable stock.',
      },
    ],
  },
  {
    id: 'admin-transactions-void',
    tag: 'Admin Transactions',
    method: 'POST',
    path: '/admin/transactions/:id/void',
    summary: 'Void transaction and restore stock',
    description:
      'Marks a completed transaction as voided with a required reason and atomically restores stock via a void_reversal movement.',
    auth: 'admin',
    requiresCsrf: true,
    pathParams: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Transaction UUID.',
        example: '550e8400-e29b-41d4-a716-446655440030',
      },
    ],
    queryParams: [],
    requestBody: {
      description: 'Void reason payload.',
      fields: [
        {
          name: 'voidReason',
          type: 'string',
          required: true,
          description: 'Reason for voiding the transaction (1-500 chars).',
          example: 'Pesanan dibatalkan pembeli',
        },
      ],
      example: {
        voidReason: 'Pesanan dibatalkan pembeli',
      },
    },
    responses: [
      {
        status: 200,
        description: 'Transaction voided and stock restored.',
        contentType: 'application/json',
        example: {
          data: {
            transaction: {
              id: '550e8400-e29b-41d4-a716-446655440030',
              status: 'voided',
            },
            product: { availableWeightKg: 42.5, availableFishCount: 85 },
            movement: { reason: 'void_reversal', deltaWeightKg: 2.0 },
            message: 'Transaksi berhasil dibatalkan dan stok dikembalikan.',
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 404,
        code: 'TRANSACTION_NOT_FOUND',
        description: 'Transaction UUID does not exist.',
      },
      {
        status: 409,
        code: 'ALREADY_VOIDED',
        description: 'Transaction has already been voided.',
      },
    ],
  },
  {
    id: 'admin-dashboard-summary',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/dashboard/summary',
    summary: 'Get KPI summary & auto-bucketed trends',
    description:
      'Returns aggregated revenue, completed sales volume, average ticket, harvest totals, and time-series buckets for up to 366 days.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD (>= 2020-01-01, <= today WIB).',
        example: '2026-11-05',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD (max 366-day span).',
        example: '2026-12-05',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'Dashboard KPI summary.',
        contentType: 'application/json',
        example: {
          data: {
            period: {
              dateFrom: '2026-11-05',
              dateTo: '2026-12-05',
              granularity: 'day',
            },
            kpis: {
              totalRevenueIdr: 4800000,
              completedTransactions: 24,
              soldWeightKg: 100,
              harvestedWeightKg: 120,
            },
            series: [],
          },
        },
      },
    ],
    errorCodes: [
      {
        status: 400,
        code: 'VALIDATION_ERROR',
        description: 'Span exceeds 366 days or date precedes 2020-01-01.',
      },
    ],
  },
  {
    id: 'admin-export-transactions',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/transactions.csv',
    summary: 'Export transactions CSV',
    description:
      'Streams filtered sales transactions as a formula-safe UTF-8 CSV file.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'pickupMethod',
        type: 'string',
        required: false,
        description: 'pickup_at_store | cod | deliver',
        example: 'pickup_at_store',
      },
      {
        name: 'status',
        type: 'string',
        required: false,
        description: 'completed | voided',
        example: 'completed',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example:
          'id,transaction_date,status,pickup_method,fish_count,weight_kg,price_per_kg_idr,total_price_idr,buyer_name,notes',
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-export-harvests',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/harvests.csv',
    summary: 'Export pond harvests CSV',
    description:
      'Streams filtered pond harvest operational notes as a formula-safe UTF-8 CSV file.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
      {
        name: 'pondLocation',
        type: 'string',
        required: false,
        description: 'Filter by pond location substring.',
        example: 'Kolam A1',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example: 'id,harvest_date,pond_location,fish_count,weight_kg,notes',
      },
    ],
    errorCodes: [],
  },
  {
    id: 'admin-export-movements',
    tag: 'Admin Dashboard & Exports',
    method: 'GET',
    path: '/admin/exports/inventory-movements.csv',
    summary: 'Export inventory movements CSV',
    description:
      'Streams filtered sellable inventory ledger entries as a formula-safe UTF-8 CSV file.',
    auth: 'admin',
    requiresCsrf: false,
    pathParams: [],
    queryParams: [
      {
        name: 'reason',
        type: 'string',
        required: false,
        description: 'restock | mortality | correction | sale | void_reversal',
        example: 'restock',
      },
      {
        name: 'dateFrom',
        type: 'string',
        required: false,
        description: 'Start date YYYY-MM-DD.',
        example: '2026-12-01',
      },
      {
        name: 'dateTo',
        type: 'string',
        required: false,
        description: 'End date YYYY-MM-DD.',
        example: '2026-12-05',
      },
    ],
    responses: [
      {
        status: 200,
        description: 'CSV attachment stream.',
        contentType: 'text/csv',
        example: 'id,created_at,reason,delta_weight_kg,delta_fish_count,notes',
      },
    ],
    errorCodes: [],
  },
];

const CACHED_DOCS_PAYLOAD: DeveloperDocsPayload = {
  title: 'Usaha Gurame API & Developer Reference',
  version: '1.0.0',
  basePath: '/api/v1',
  guides: PROJECT_GUIDES,
  endpoints: API_ENDPOINTS,
};

export function getDeveloperDocsPayload(): DeveloperDocsPayload {
  return CACHED_DOCS_PAYLOAD;
}

function toOpenApiParamType(type: ApiFieldDoc['type']): {
  type: string | string[];
  nullable?: boolean;
} {
  if (type === 'nullable-string') {
    return { type: ['string', 'null'] };
  }
  return { type };
}

function toOpenApiPath(path: string): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

const openApiSpecCache = new Map<
  string,
  ReturnType<typeof createOpenApiSpec>
>();

export function buildOpenApiSpec(serverUrl: string) {
  const cached = openApiSpecCache.get(serverUrl);
  if (cached) return cached;
  const spec = createOpenApiSpec(serverUrl);
  if (openApiSpecCache.size < 16) {
    openApiSpecCache.set(serverUrl, spec);
  }
  return spec;
}

function createOpenApiSpec(serverUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const endpoint of API_ENDPOINTS) {
    const openApiPath = toOpenApiPath(endpoint.path);
    const parameters = [
      ...endpoint.pathParams.map((param) => ({
        name: param.name,
        in: 'path',
        required: true,
        description: param.description,
        schema: toOpenApiParamType(param.type),
        example: param.example,
      })),
      ...endpoint.queryParams.map((param) => ({
        name: param.name,
        in: 'query',
        required: param.required,
        description: param.description,
        schema: toOpenApiParamType(param.type),
        example: param.example,
      })),
    ];

    const responses: Record<string, unknown> = {};
    for (const response of endpoint.responses) {
      responses[String(response.status)] = {
        description: response.description,
        content: {
          [response.contentType]: {
            example: response.example,
          },
        },
      };
    }

    for (const err of endpoint.errorCodes) {
      if (!responses[String(err.status)]) {
        responses[String(err.status)] = {
          description: err.description,
          content: {
            'application/json': {
              example: {
                error: { code: err.code, message: err.description },
              },
            },
          },
        };
      }
    }

    const operation: Record<string, unknown> = {
      operationId: endpoint.id,
      tags: [endpoint.tag],
      summary: endpoint.summary,
      description: endpoint.description,
      parameters,
      responses,
    };

    if (endpoint.auth === 'admin') {
      operation.security = [{ bearerAuth: [] }];
    }

    if (endpoint.requestBody) {
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const field of endpoint.requestBody.fields) {
        properties[field.name] = {
          ...toOpenApiParamType(field.type),
          description: field.description,
          ...(field.example !== undefined ? { example: field.example } : {}),
        };
        if (field.required) required.push(field.name);
      }

      operation.requestBody = {
        required: true,
        description: endpoint.requestBody.description,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties,
              ...(required.length ? { required } : {}),
            },
            example: endpoint.requestBody.example,
          },
        },
      };
    }

    paths[openApiPath] ??= {};
    paths[openApiPath][endpoint.method.toLowerCase()] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Usaha Gurame API',
      version: '1.0.0',
      description:
        'Public storefront, authentication, and pond-side admin operations API for Usaha Gurame.',
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    paths,
  };
}
