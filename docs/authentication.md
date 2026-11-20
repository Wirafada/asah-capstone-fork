# Admin authentication

Admins sign in with email and password at `/login`. Successful login opens `/dashboard`, which contains a heading, logout, and a link to `/settings/password`. Customers use the public website without accounts. Registration, MFA, and account-management screens are not included.

## Configure your existing services

Use your existing local PostgreSQL server. SMTP is optional: leave all `SMTP_*` values and `MAIL_FROM` empty to start without email delivery. Login, session refresh, logout, and password change work without SMTP. Configure your existing SMTP service later to enable new recovery emails. These commands do not install services or create databases.

1. Copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.example` to `apps/web/.env` if those local files do not already exist.
2. Fill the required values below. Real credentials belong only in ignored `.env` files. Restart the API after configuration changes.
3. Apply migrations, seed the admin, and start development:

```sh
npm run db:migrate:up
npm run db:seed:admin
npm run dev
```

The API refuses to start with missing/invalid authentication configuration. Configuration errors identify fields without printing their values. API process environment values take precedence over `.env`.

### Values you supply

SMTP settings below are required only when enabling email delivery. Supply host, port, both TLS flags, and sender together; incomplete SMTP configuration is rejected. Credentials are optional as a pair when the provider supports unauthenticated delivery.

| Variables                                                           | Required information                                                                                                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | Existing application database, username/password, host/socket, port, and SSL mode. Use a PostgreSQL connection URI; percent-encode special characters in credentials.           |
| `TEST_DATABASE_URL`                                                 | Existing dedicated test database with a different database name. Required by `test:db`, not server startup.                                                                     |
| `JWT_SECRET`                                                        | Random signing secret of at least 32 bytes. Generate locally with `openssl rand -hex 32`; keep it out of source control. Changing it invalidates access tokens.                 |
| `JWT_ISSUER`, `JWT_AUDIENCE`                                        | Your chosen issuer/application identifiers. Issuing and verification use the same configuration.                                                                                |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`                       | Credentials for the explicit seeder. New passwords must have 15–128 Unicode characters. Quote `.env` values containing `#` or intentional leading/trailing spaces.              |
| `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`                               | Existing SMTP host, port, and sender email address.                                                                                                                             |
| `SMTP_SECURE`                                                       | `true` for immediate TLS (usually port 465); `false` for SMTP with STARTTLS.                                                                                                    |
| `SMTP_REQUIRE_TLS`                                                  | Whether STARTTLS is mandatory when immediate TLS is disabled. Set according to your provider; use encrypted delivery in production. Certificate verification is never disabled. |
| `SMTP_USER`, `SMTP_PASSWORD`                                        | Both credentials, or both empty for a service without authentication.                                                                                                           |
| `LOGIN_RATE_LIMIT`, `LOGIN_RATE_WINDOW_SECONDS`                     | Login requests allowed per IP/window.                                                                                                                                           |
| `RECOVERY_RATE_LIMIT`, `RECOVERY_RATE_WINDOW_SECONDS`               | Forgotten-password requests allowed per IP/window.                                                                                                                              |
| `REFRESH_RATE_LIMIT`, `REFRESH_RATE_WINDOW_SECONDS`                 | Refresh requests and a separate logout budget allowed per IP/window.                                                                                                            |
| `CHANGE_PASSWORD_RATE_LIMIT`, `CHANGE_PASSWORD_RATE_WINDOW_SECONDS` | Password-change requests allowed per IP/window.                                                                                                                                 |
| `RESET_PASSWORD_RATE_LIMIT`, `RESET_PASSWORD_RATE_WINDOW_SECONDS`   | Password-reset submissions allowed per IP/window.                                                                                                                               |
| `PORT`, `CLIENT_ORIGIN`                                             | API port and exact allowed frontend origin. The existing local examples are port 3000 and `http://localhost:5173`.                                                              |
| `VITE_API_BASE_URL`                                                 | Public API URL in the web environment, including `/api/v1`. The existing local example is `http://localhost:3000/api/v1`. Never place secrets in `VITE_` variables.             |

Rate limits must be positive integers up to 100000, with windows from 1 to 86400 seconds. There are no implicit rate-limit defaults. Rejected requests return HTTP 429 with `Retry-After` and an Indonesian warning. The in-memory limiter supports one API process; multiple instances need a shared store. Express does not trust proxy headers by default. Before using a reverse proxy, configure trusted proxies to match the actual deployment so client IPs cannot be spoofed.

Approved lifetimes are documented in `.env.example` and validated: `ACCESS_TOKEN_TTL_SECONDS=900`, `REFRESH_TOKEN_TTL_SECONDS=604800`, and `PASSWORD_RESET_TTL_SECONDS=1800`.

## Database commands

Run these from the repository root:

```sh
npm run db:migrate:create -- descriptive-migration-name
npm run db:migrate:up
npm run db:seed:admin
```

Migrations are TypeScript files under `apps/api/src/db/migrations`. Migration history is recorded in `pgmigrations`. Pending migrations run transactionally with the package's advisory locking; server startup never applies migrations automatically. The database user must be allowed to create tables and indexes in the configured application database's public schema.

`npm run db:migrate:down` rolls back the latest migration. Rolling back the authentication migration deletes all authentication tables and their data; do this only when you intend to remove them.

The seeder validates credentials, hashes the password with Argon2id, and inserts an admin only when the normalized email is absent. Rerunning it never changes an existing name or password. Use password change or recovery for existing accounts.

## API contract

All paths below are relative to `/api/v1/auth`. Every POST requires `X-CSRF-Protection: 1`; browser origins must match `CLIENT_ORIGIN`. Cookie endpoints require a cookie-aware HTTP client (`withCredentials` in the web app). Authentication responses use `Cache-Control: no-store`.

| Method/path             | JSON body or authentication                                       | Success                                                      |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------ |
| `POST /login`           | `{ email, password }`                                             | 200; access token, admin details, refresh cookie             |
| `POST /refresh`         | Refresh cookie                                                    | 200; new access token and rotated cookie                     |
| `POST /logout`          | Refresh cookie if present                                         | 200; session revoked and cookie cleared; repeatable          |
| `GET /me`               | `Authorization: Bearer <accessToken>`                             | 200; admin details                                           |
| `POST /change-password` | Bearer token; `{ currentPassword, newPassword, confirmPassword }` | 200; all sessions and reset links invalidated                |
| `POST /forgot-password` | `{ email }`                                                       | 202; identical acknowledgement for existing/unknown accounts |
| `POST /reset-password`  | `{ token, newPassword, confirmPassword }`                         | 200; password replaced, all sessions/reset links invalidated |

Login and refresh return:

```json
{
  "data": {
    "user": {
      "id": "uuid",
      "name": "Admin",
      "email": "admin@example.test",
      "role": "admin"
    },
    "accessToken": "signed-jwt",
    "expiresIn": 900,
    "message": "Berhasil masuk."
  }
}
```

Other mutations return `{ "data": { "message": "…" } }`; `/me` returns `{ "data": { "user": { ... } } }`. Password hashes and refresh/reset tokens are never returned in JSON. Errors use the existing `{ error: { code, message, details? } }` envelope. Field details identify paths such as `body.email`. Status codes include 400 for invalid input/reset links, 401 for invalid authentication, 403 for origin/header rejection, 429 for throttling, and a generic 500 for unexpected failures.

## Session and recovery behaviour

When SMTP is not configured, `POST /forgot-password` returns HTTP 503 with `RECOVERY_UNAVAILABLE` and an Indonesian warning, identically for every email. No account lookup, reset-token creation, or email delivery occurs. Existing reset links can still be used until they expire.

Access JWTs are signed with HS256 through `jose`. Every minute the API deletes up to 500 expired sessions and 500 expired reset tokens. Deleting a session cascades to its refresh tokens; consumed hashes remain until session expiry for replay detection. Apply all pending migrations for the retention indexes.

The API verifies algorithm, issuer, audience, expiry, user ID, and session ID, then checks the live database session. Logout and password changes therefore revoke access immediately, even before JWT expiry. Refresh cookies cannot authenticate Bearer-only routes.

Refresh tokens are random opaque values; only SHA-256 hashes are stored. Each refresh consumes the previous token transactionally. Reuse revokes the entire session, and renewal never extends its original seven-day deadline. Refresh cookies are HttpOnly, host-only, `SameSite=Lax`, scoped to `/api/v1/auth`, and Secure in production.

The frontend holds access JWTs only in memory and restores sessions using the refresh cookie after reload. Initialization is shared across React StrictMode mounts. Protected requests record the login generation and account identity; expired requests are never replayed after either changes. Refreshes use one pending promise per tab and Web Locks across tabs on supported secure browsers (including localhost). Browsers without Web Locks fall back to per-tab coordination; concurrent refreshes across tabs can then cause replay revocation and require login again. Logout notifications contain no credentials and propagate through storage events. Temporary connectivity failures show retry/error feedback rather than silently treating a session as invalid.

Passwords use Argon2id with 19 MiB memory, two iterations, and one parallel lane. Spaces and Unicode are supported; password text is never trimmed or silently truncated. Existing and unknown accounts produce the same invalid-login message.

Recovery sends a single-use link to the configured frontend origin, with the token in the URL fragment. The page removes the fragment after reading it. Reset-token hashes expire after 30 minutes, and requests have a 60-second per-account cooldown enforced transactionally across API instances. New requests preserve earlier unexpired links, including when delivery fails; successful password changes/resets invalidate all outstanding links. Password changes/resets require a fresh login; successful reset does not automatically authenticate the user.

Forgotten-password acknowledgement is sent before account lookup/email delivery. Delivery errors are logged without transport details or tokens, and the public response stays neutral. Sending is best effort without a durable queue; if delivery fails or the server stops, request a new link. Graceful shutdown waits for in-flight delivery work within the shutdown timeout.

Production requires HTTPS and same-site frontend/API domains (for example, `app.example.com` and `api.example.com`). Configure your frontend static host to rewrite application routes to `index.html`. The public `/` status page is preserved. Enabled production SMTP requires immediate TLS or mandatory STARTTLS.

## Verification

```sh
npm run check
npm run test:db
```

The normal check covers formatting, lint, types, API tests with injected services, real password hashing/JWT verification, frontend component/session tests, and builds. It does not claim a live database or SMTP connection.

The explicit database suite requires both database URLs with explicit, different database names. Connection query parameters `database`, `dbname`, and `options` are rejected to prevent overriding database identity or schema isolation. It creates a randomly named schema only in the existing test database, exercises real migrations up/down/up and transactional authentication behaviour, and drops that schema afterward. The test role needs schema-creation permission. It never creates or drops a database and never intentionally writes to the application database. Email delivery is injected in this suite; actual SMTP delivery needs separate manual verification.

For a live acceptance check: migrate, seed, start both apps, sign in at `/login`, reload `/dashboard`, change the password, and sign in with the new password. Repeat logout and try accessing `/dashboard` without authentication. Without SMTP, confirm that recovery shows the unavailable warning. With SMTP configured, request recovery, open the delivered link, reset the password, and confirm that previous sessions and reused links are rejected. Configure the relevant local settings before running each check.

[Documentation index](README.md)
