# Developer Portal (`developer.<domain>` & `/developer`)

Custom-built React API documentation, concise project guides, and interactive Live API Runner integrated into `@fullstack/web` and backed by `@fullstack/api`.

## Routing & Host Separation

- **Production (`developer.<domain>`)**: [vercel.json](../../vercel.json) proxies `/api/*` same-origin to the Render API service and serves the static SPA (while disallowing indexing via `X-Robots-Tag` and `/robots-disallow.txt`). Setting `VITE_DEVELOPER_HOST=developer.<domain>` causes [`resolveAppMode`](../../apps/web/src/lib/app-mode.ts) to return `'developer'`, exposing the portal at `/`, `/guides/:guideSlug`, and `/endpoints/:endpointId` while hiding storefront and admin routes.
- **Local Development**: When both `VITE_ADMIN_HOST` and `VITE_DEVELOPER_HOST` are empty, `resolveAppMode()` returns `'all'` and mounts the Developer Portal at `/developer`.

## Backend Access Gate & OpenAPI Spec

- `GET /api/v1/developer/session`: Reports `{ unlocked, gateEnabled }` without exposing secrets.
- `POST /api/v1/developer/auth`: Rate-limited (`10` attempts / `15m`) endpoint that requires `X-CSRF-Protection: 1` and an allowed origin (`DEVELOPER_ORIGIN` only in production), verifies `DEVELOPER_ACCESS_KEY` with constant-time digest comparison, and sets an `HttpOnly` `developer_session` JWT cookie (`SameSite=None; Secure` in production for cross-origin API support) scoped to `/api/v1/developer` with audience `${JWT_AUDIENCE}:developer` and a key fingerprint claim so rotating `DEVELOPER_ACCESS_KEY` invalidates active sessions.
- `POST /api/v1/developer/logout`: Clears the `developer_session` cookie.
- `GET /api/v1/developer/docs`: Protected by the developer session; returns the structured endpoint catalog and project guides (`src/data/developer-docs.ts`), updated for the Indonesian DS schemas (`produk`, `panen`, `transaksi`, `mutasi_stok`, `semua`, `sumber_data`) and `DS_API_KEY` usage.
- `GET /api/v1/developer/openapi.json`: Protected by the developer session; returns an OpenAPI 3.1.0 JSON specification (`?download=1` adds `Content-Disposition: attachment`) defining `bearerAuth` (JWT), `apiKeyAuth` (`X-API-Key` for `DS_API_KEY`), and `cookieAuth` (`admin_refresh`).

When `DEVELOPER_ACCESS_KEY` is unset in non-production environments, `gateEnabled` is `false` so local development works immediately. In production, `https://` `DEVELOPER_ORIGIN` and `DEVELOPER_ACCESS_KEY` (min 12 chars) are always required on API startup.

## Live API Runner & Admin Authentication

- Public endpoints (`GET /health`, `GET /product`) run directly from the browser.
- Mutating and admin endpoints require `X-CSRF-Protection: 1` and `Authorization: Bearer <token>`, so `DEVELOPER_ORIGIN` is included in the API CORS and CSRF origin allowlists when configured (`X-API-Key` is also included in CORS `allowedHeaders`).
- Developers can sign in with admin credentials via `POST /api/v1/auth/login` or paste a Bearer JWT / `DS_API_KEY` inside the **Authorize** panel; tokens remain in React memory only.
