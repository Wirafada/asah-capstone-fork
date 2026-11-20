# Fullstack

This project is for a gurame fish business that sells by kilogram. Customers browse the product and start a WhatsApp conversation with their requested weight. Admins maintain product information and inventory, record harvests, and enter sales completed outside the website.

Start with the [product knowledge](docs/product/product-knowledge.md) to understand the application. The [documentation index](docs/README.md) is the entry point for project documentation. Setup and development instructions for the current codebase are below.

An npm workspaces monorepo containing an Express API and a React application built with Vite. Both apps use strict TypeScript and build independently.

## Getting started

Use Node 26 LTS and npm 11 or newer. If you use nvm:

```sh
nvm install
nvm use
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# Fill required API configuration using your existing PostgreSQL. SMTP is optional.
# See docs/authentication.md before running these commands.
npm run db:migrate:up
npm run db:seed:admin
npm run dev
```

The frontend runs at <http://localhost:5173> and the API health endpoint at <http://localhost:3000/api/v1/health>. The frontend displays the live API connection status. Stop both processes with Ctrl+C. If either development process exits, the other is stopped too. Vite fails instead of switching ports if port 5173 is already occupied.

The API requires database, signing, and rate-limit configuration; SMTP is optional. Configuration is documented in [authentication setup](docs/authentication.md) and `apps/api/.env.example`. No database, SMTP service, or default admin credentials are created automatically. Keep real values out of version control. After cloning a repository containing the lockfile, use `npm ci` for a reproducible installation.

## Commands

Run these from the repository root:

| Command                                       | Purpose                                                        |
| --------------------------------------------- | -------------------------------------------------------------- |
| `npm run dev`                                 | Start both apps with automatic reloading                       |
| `npm run dev:api`                             | Start only the Express API                                     |
| `npm run dev:web`                             | Start only the React frontend                                  |
| `npm run build`                               | Type-check and build both apps                                 |
| `npm run lint`                                | Run ESLint without modifying files                             |
| `npm run typecheck`                           | Type-check source, tests, and app configuration                |
| `npm test`                                    | Run both test suites once                                      |
| `npm run format`                              | Format files and sort Tailwind classes                         |
| `npm run format:check`                        | Check formatting without modifying files                       |
| `npm run db:migrate:create -- migration-name` | Create a TypeScript migration                                  |
| `npm run db:migrate:up`                       | Apply pending database migrations                              |
| `npm run db:migrate:down`                     | Roll back the latest migration (removes affected data)         |
| `npm run db:seed:admin`                       | Create the configured admin if absent                          |
| `npm run test:db`                             | Run integration tests in the configured separate test database |
| `npm run check`                               | Run formatting, lint, types, tests, and builds                 |

For watch-mode tests, use `npm run test:watch --workspace @fullstack/api` or `npm run test:watch --workspace @fullstack/web`.

## Structure and responsibilities

```text
apps/
  api/
    src/
      config/        Environment schema and configuration parsing
      controllers/   HTTP request and response handling
      db/            PostgreSQL pool and versioned migrations
      repositories/  Parameterized persistence queries
      services/      Authentication, hashing, JWTs, and SMTP
      scripts/       Explicit migration and admin seed commands
      middleware/    Error handling and unmatched routes
      routes/        URL-to-controller mappings
      validation/    Reusable Joi request validation
      app.ts         Express setup without binding a port
      server.ts      Environment loading, listening, and shutdown
    tests/           API integration and validation tests
  web/
    src/
      api/           Axios client, request services, and response types
      components/    Route guards and shadcn/ui components
      hooks/         React state and request lifecycle management
      pages/         Page-level presentation
      app.tsx        Application composition
      main.tsx       React entry point
      index.css      Tailwind import and global styling
    tests/           Component and request-service tests
```

Use technical layers as the application grows. Add backend `services/` for business logic and `repositories/` for persistence when those responsibilities exist. Add frontend `components/` for reusable UI when there are components to share. Avoid adding empty placeholder layers or a service that merely forwards a controller call.

Keep runtime dependencies in the app that uses them. Shared tools and their configuration live at the root. There is one npm lockfile. No shared runtime package is needed yet; introduce one when there is actual reusable code or a contract that both apps consume.

### Adding an API feature

1. Add its Joi schemas under `validation/` and route definitions under `routes/`.
2. Apply `validate({ body: schema, query: schema, params: schema })` to the relevant route, specifying only the parts it uses. Joi conversion and defaults are enabled, and all validation failures are collected. Object schemas reject unknown keys by default; choose different behavior explicitly in the schema when necessary.
3. Read converted inputs from `response.locals.validated`, using a controller-local type for the feature's schema. The original `request.body`, `request.params`, and `request.query` stay unchanged, including Express 5's read-only query getter. Imported `ValidatedRequest` describes the available request parts; narrow their values to the feature's validated types.
4. Put HTTP handling in a controller. Add business and persistence layers when needed. Express 5 forwards rejected async controllers to the centralized error handler; use `HttpError` for intentional HTTP errors.
5. Mount the router under `/api/v1` and cover its behavior with Supertest. Use `createApp` for HTTP tests without starting the production server.

Successful responses use a `data` envelope. The starter exposes:

```http
GET /api/v1/health
```

```json
{ "data": { "status": "ok" } }
```

Errors have an `error` envelope. Validation failures include `details` entries containing a dotted request path and a message. Other errors omit `details` when unnecessary:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Periksa kembali data yang Anda masukkan.",
    "details": [{ "path": "body.name", "message": "\"name\" is required" }]
  }
}
```

Unknown routes return JSON 404 responses, malformed JSON returns 400, and oversized JSON bodies return 413. Unexpected errors are logged server-side and return a generic 500 message without internal details. JSON bodies are limited to 1 MB.

### Adding a frontend feature

1. Add typed request functions under `api/`, reusing the shared Axios client. Its request timeout is ten seconds. Pass an `AbortSignal` when a request follows a component lifecycle.
2. Manage loading, success, and failure states in a hook; cancel pending requests during effect cleanup and ignore cancelled results.
3. Compose presentation under `pages/` and extract reusable UI into `components/` as needed. Use Tailwind utilities; Prettier sorts their order.
4. Test meaningful user states and interactions with React Testing Library, and test request behavior independently of presentation.

Joi is backend-only. Admin authentication includes React Router, shadcn/ui forms, in-memory Bearer tokens, and rotating HttpOnly refresh cookies. See [the authentication contract and setup](docs/authentication.md). Session restoration is intentionally shared across mounts; do not abort a refresh on StrictMode effect cleanup.

## Configuration and independent builds

| App | Variable            | Default                        | Meaning                                                                 |
| --- | ------------------- | ------------------------------ | ----------------------------------------------------------------------- |
| API | `NODE_ENV`          | `development`                  | `development`, `test`, or `production`                                  |
| API | `PORT`              | `3000`                         | Integer from 1 through 65535                                            |
| API | `CLIENT_ORIGIN`     | `http://localhost:5173`        | Exact allowed HTTP(S) frontend origin, without a path or trailing slash |
| Web | `VITE_API_BASE_URL` | `http://localhost:3000/api/v1` | Public API base URL, including the version prefix                       |

The API reads `.env` from its working directory; the workspace scripts run in `apps/api`. Existing process environment values take precedence over `.env`. Joi validates configuration before the server binds a port and reports invalid field names without printing their values. Unknown environment variables are allowed and excluded from the returned app configuration.

Vite loads the web environment from `apps/web`. Variables prefixed with `VITE_` are public and compiled into the frontend bundle: configure them before building, keep secrets on the API, and restart Vite after changing local environment files.

```sh
npm run build
npm run start --workspace @fullstack/api
```

The API starts from `apps/api/dist/server.js` and closes its HTTP server on SIGINT/SIGTERM, allowing up to ten seconds for active requests to finish. The frontend output is `apps/web/dist`; serve it from a separate static host. For local inspection of the built frontend, run `npm run preview --workspace @fullstack/web`. Vite preview is a local verification tool.

Set the API's `CLIENT_ORIGIN` to the actual frontend origin and build the frontend with its deployed API URL. Express does not serve the frontend bundle. Use HTTPS on same-site frontend/API domains for production, and configure your static host to serve `index.html` for frontend routes. PostgreSQL is an external prerequisite; SMTP is optional and needed only for new recovery emails. Deployment infrastructure, Docker, and CI are outside this implementation.
