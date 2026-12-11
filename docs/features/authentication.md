# Admin Authentication

Admins sign in with email and password at `/login`. Successful login opens `/dashboard` inside the protected [Pond-Side Admin Shell](admin-shell.md), with password updates available at `/settings/password` and account recovery at `/forgot-password` and `/reset-password`. Customers browse the public website without accounts; self-registration and MFA are outside scope.

## Key files

| Workspace        | Files                                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/config/env.ts`, `src/config/auth-env.ts`, `src/db/migrations/*_auth*`, `src/routes/auth.ts`, `src/services/auth.service.ts`, `src/middleware/admin-auth.ts`, `src/middleware/admin-router.ts`, `src/scripts/seed-admin.ts` |
| `@fullstack/web` | `src/api/auth.ts`, `src/hooks/use-auth.ts`, `src/components/auth-guard.tsx`, `src/pages/auth-page.tsx`, `tests/auth-pages.test.tsx`                                                                                             |

---

## Configure your existing services

Use your existing local PostgreSQL server. SMTP is optional: leave all `SMTP_*` values and `MAIL_FROM` empty to run locally without email delivery. Login, session refresh, logout, and password change work without SMTP; configure SMTP later to enable password-recovery emails.

1. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env` if they do not already exist.
2. Supply the required configuration values below inside `apps/api/.env` (never commit real secrets). Restart the API after editing `.env`.
3. Run migrations, seed the initial admin and default product, and start development:

```sh
npm run db:migrate:up
npm run db:seed:admin
npm run db:seed:product
npm run dev
```

The API validates configuration before binding a port and reports invalid field names without printing secret values. Process environment variables take precedence over `.env`.

### Values you supply

SMTP settings are required only when enabling recovery emails; when enabled, supply host, port, both TLS flags, and sender together. Credentials (`SMTP_USER`, `SMTP_PASSWORD`) are optional as a pair if your mail server supports unauthenticated delivery.

| Variables                                                           | Required information                                                                                                                                                       |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | Existing application database PostgreSQL URI (username/password percent-encoded, host/socket, port, and SSL mode).                                                         |
| `TEST_DATABASE_URL`                                                 | Existing dedicated test database with a different database name. Required by `npm run test:db`, not server startup.                                                        |
| `JWT_SECRET`                                                        | Random signing secret of at least 32 bytes (`openssl rand -hex 32`). Changing it invalidates active access tokens.                                                         |
| `JWT_ISSUER`, `JWT_AUDIENCE`                                        | Chosen issuer and audience identifiers matched during token signing and verification.                                                                                      |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`                       | Credentials for `npm run db:seed:admin`. Passwords must be 15–128 Unicode characters; quote `.env` values containing `#` or intentional leading/trailing spaces.           |
| `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`                               | Optional SMTP host, port, and sender address.                                                                                                                              |
| `SMTP_SECURE`                                                       | `true` for implicit TLS (port 465); `false` for plain/STARTTLS.                                                                                                            |
| `SMTP_REQUIRE_TLS`                                                  | Require STARTTLS when `SMTP_SECURE=false`. Production requires `SMTP_SECURE=true` or `SMTP_REQUIRE_TLS=true`. Certificate verification is never disabled.                  |
| `SMTP_USER`, `SMTP_PASSWORD`                                        | Both set, or both empty for unauthenticated local mail catchers.                                                                                                           |
| `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_SECONDS`                     | Login requests allowed per IP/window.                                                                                                                                      |
| `RECOVERY_RATE_LIMIT`, `RECOVERY_RATE_WINDOW_SECONDS`               | Forgotten-password requests allowed per IP/window.                                                                                                                         |
| `REFRESH_RATE_LIMIT`, `REFRESH_RATE_WINDOW_SECONDS`                 | Refresh requests and a separate logout budget allowed per IP/window.                                                                                                       |
| `CHANGE_PASSWORD_RATE_LIMIT`, `CHANGE_PASSWORD_RATE_WINDOW_SECONDS` | Password-change requests allowed per IP/window.                                                                                                                            |
| `RESET_PASSWORD_RATE_LIMIT`, `RESET_PASSWORD_RATE_WINDOW_SECONDS`   | Password-reset submissions allowed per IP/window.                                                                                                                          |
| `PORT`, `CLIENT_ORIGIN`, `ADMIN_ORIGIN`, `DEVELOPER_ORIGIN`         | API port and exact allowed origins (local default `CLIENT_ORIGIN=http://localhost:5173`; `ADMIN_ORIGIN` defaults to `CLIENT_ORIGIN`; `https://` required in `production`). |
| `DEVELOPER_ACCESS_KEY`                                              | Optional locally (`12`–`256` chars); required in `production` when `DEVELOPER_ORIGIN` is set.                                                                              |
| `DS_API_KEY`                                                        | Optional read-only key (`16`–`256` chars, no whitespace) allowing DS/AI `GET` and CSV export access via `X-API-Key` or `Authorization: Bearer`.                            |
| `TRUST_PROXY`                                                       | Reverse-proxy hops (`false` locally; `1`–`10` behind Caddy/Nginx).                                                                                                         |
| `VITE_API_BASE_URL`                                                 | Public API base URL in `apps/web/.env`, including `/api/v1` (local default: `http://localhost:3000/api/v1`).                                                               |

Rate limits must be positive integers up to `100000`, with windows between `1` and `86400` seconds. Exceeded budgets return HTTP `429` with `Retry-After` and a Bahasa Indonesia warning. Approved token lifetimes are validated in `.env.example`: `ACCESS_TOKEN_TTL_SECONDS=900`, `REFRESH_TOKEN_TTL_SECONDS=604800`, and `PASSWORD_RESET_TTL_SECONDS=1800`.

---

## Database migrations & admin seeder

```sh
npm run db:migrate:create -- descriptive-migration-name
npm run db:migrate:up
npm run db:seed:admin
```

- Migrations live under `apps/api/src/db/migrations` and record history in `pgmigrations` using advisory locks (`migrate.ts` ignores `*.map` and `*.d.ts` files). Server startup never runs migrations automatically.
- `npm run db:migrate:down` rolls back only the latest migration and deletes affected tables/rows.
- `npm run db:seed:admin` hashes `ADMIN_PASSWORD` with Argon2id and inserts the admin only if the normalized email does not exist; re-running it never overwrites an existing account's name or password.

---

## Auth API contract (`/api/v1/auth`)

Every `POST` requires `X-CSRF-Protection: 1`, an allowed `Origin` (`CLIENT_ORIGIN`, `ADMIN_ORIGIN`, or `DEVELOPER_ORIGIN` when configured), and a non-empty `Origin` header whenever `NODE_ENV=production`. Cookie endpoints require `withCredentials: true`. All auth responses set `Cache-Control: no-store`.

| Method & path           | Body or authentication                                            | Success                                                       |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| `POST /login`           | `{ email, password }`                                             | `200`; access token, admin profile, `HttpOnly` refresh cookie |
| `POST /refresh`         | Refresh cookie                                                    | `200`; new access token and rotated refresh cookie            |
| `POST /logout`          | Refresh cookie (if present)                                       | `200`; session revoked and cookie cleared (idempotent)        |
| `GET /me`               | `Authorization: Bearer <accessToken>`                             | `200`; `{ data: { user } }`                                   |
| `POST /change-password` | Bearer token; `{ currentPassword, newPassword, confirmPassword }` | `200`; all sessions and reset tokens invalidated              |
| `POST /forgot-password` | `{ email }`                                                       | `202`; neutral acknowledgement (or `503` if SMTP disabled)    |
| `POST /reset-password`  | `{ token, newPassword, confirmPassword }`                         | `200`; password replaced, all sessions/reset links revoked    |

### Reusable admin middleware (`src/middleware/admin-auth.ts` & `admin-router.ts`)

Protected admin modules (`/api/v1/admin/*`, starting with [Product & Store Settings](product-settings.md)) mount via `createAdminRouter(middleware, rateLimitConfig)` (`limiter` → `requireAdminAuth` → `requireCsrf`, with `Cache-Control: no-store`), backed by `createAdminAuthMiddleware(authService, allowedOrigins, dsApiKey?, nodeEnv?)`:

- `requireAdminAuth`:
  1. If `DS_API_KEY` is configured and matches `X-API-Key` or `Authorization: Bearer <token>` (constant-time SHA-256 `timingSafeEqual`), permits `GET` requests with synthetic `res.locals.auth` (`role: 'ds_reader'`, `id: 'ds-service'`) and rejects mutating verbs with `403 READ_ONLY_API_KEY`.
  2. Otherwise extracts `Authorization: Bearer <token>`, verifies JWT claims and active database session via `authService.authenticate`, checks `user.role === 'admin'`, and populates `res.locals.auth`.
- `requireCsrf`: Enforces `X-CSRF-Protection: 1`, requires a non-empty `Origin` in `production`, and validates `Origin` against the configured allowlist (`CLIENT_ORIGIN`, `ADMIN_ORIGIN`, `DEVELOPER_ORIGIN`) on `POST`, `PUT`, `PATCH`, and `DELETE`, rejecting violations with `403 FORBIDDEN_ORIGIN`. CORS (`src/app.ts`) explicitly allows `Content-Type`, `Authorization`, `X-CSRF-Protection`, and `X-API-Key`.

---

## Session, security & UI behavior

- **Access & refresh lifecycle:** Access JWTs (`HS256` via `jose`) live exclusively in frontend memory. Refresh tokens are random opaque secrets stored as SHA-256 hashes in PostgreSQL; each refresh transactionally rotates the token, revokes the entire session on token replay, and caps total session lifetime at 7 days. Every 60 seconds `server.ts` purges up to 500 expired sessions and 500 expired reset tokens.
- **Cross-tab frontend coordination (`src/api/auth.ts`):** Session initialization is shared across React StrictMode mounts. Refresh calls share a single promise per tab and coordinate across tabs via Web Locks when available, while logout broadcasts a credential-free storage event across open tabs.
- **Password hashing & recovery:** Passwords use Argon2id (`19 MiB` memory, 2 iterations, 1 lane) supporting 15–128 Unicode code points (`Array.from(password).length`) without trimming spaces. Recovery links carry `#token=<43-char-base64url>` in the URL fragment, which `AuthPage` strips immediately via `history.replaceState` on mount.
- **Auth screens (`src/pages/auth-page.tsx`):**
  - Guest/public modes (`/login`, `/forgot-password`, `/reset-password`) render a two-column split layout on desktop (`lg:grid-cols-2`) with the pond hero photograph (`src/assets/pond-hero.jpg`), operational tagline, back navigation link, and [ThemeToggle](design-system.md).
  - Authenticated password change (`/settings/password`, `mode="change"`) renders inside `AdminLayout` as a centered security card so sidebar/bottom navigation and the live stock header remain accessible.
  - Password forms include an accessible show/hide toggle (`aria-pressed`, `"Tampilkan/Sembunyikan kata sandi"`), focus-managed `Alert` banners on errors, field-level `aria-invalid` / `aria-describedby` wiring, and `sonner` toast notifications.

---

## Verification

```sh
npm run check
npm run test:db
```

- `apps/api/tests/auth-http.test.ts` & `apps/api/tests/db/auth.test.ts` verify HTTP contracts, CSRF/rate limits, schema-isolated migrations, refresh replay revocation, and recovery cooldowns.
- `apps/web/tests/auth-pages.test.tsx` verifies login, recovery, fragment stripping, password visibility toggling, session guard states, and password change flows.

---

- [Documentation hub](../README.md)
- [Developer onboarding](../onboarding.md)
- [Technical debt](../tech-debt.md)
