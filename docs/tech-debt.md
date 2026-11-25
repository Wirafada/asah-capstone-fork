# Technical Debt (UI Coverage Gaps & Backend Backlog)

This document tracks **Front-End UI design debt** (screens, responsive breakpoints, overlays, and component states implemented in `@fullstack/web` that **do not yet have a corresponding artboard or specification in Wonder Design**, `Capstone Project Front-End UI`) alongside **deferred Backend & infrastructure technical debt** (`apps/api`).

Whenever designers update the Wonder file or developers touch these surfaces, consult this list so code-first UI remains aligned with the [Warm Stone + Deep Pond Emerald design system](features/design-system.md) and queued backend hardening is not overlooked.

---

## Baseline: What Wonder Design currently covers

The `Capstone Project Front-End UI` Wonder file currently contains **39 artboards** and **3 reusable library components** (`ButtonPrimary`, `FormUnitField`, `MetricSummary`):

| Canvas group                 | Desktop (`1440px`) Terang / Gelap | Mobile (`390px`) Terang / Gelap | Notes                                                                   |
| ---------------------------- | --------------------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| `00 Sistem Desain Dan Alur`  | Reference sheet (`1440px`)        | —                               | Typography, light/dark swatches, status badges                          |
| `01 Beranda` & `Stok Habis`  | Covered                           | Covered                         | Planned for Phase 6 storefront                                          |
| `02 Masuk` (`/login`)        | Covered                           | Covered                         | Implemented in `AuthPage mode="login"`                                  |
| `02 Pemulihan` (`/forgot`)   | Covered                           | Covered                         | Implemented in `AuthPage mode="forgot"`                                 |
| `02 Atur Ulang` (`/reset`)   | Covered                           | **Missing**                     | Mobile layout extrapolated in code                                      |
| `03 Ringkasan`               | Covered (Phase 7 KPI state)       | Covered (Phase 7 KPI state)     | No Phase 2 empty/interim state in Wonder                                |
| `04 Stok`                    | Covered                           | Covered                         | Implemented in `InventoryPage` (Phase 3); dialogs/alerts code-first     |
| `05 Panen` & `Panen Ke Stok` | Covered                           | Covered                         | Implemented in `HarvestsPage` (Phase 4); edit/delete/filters code-first |
| `06 Transaksi`               | Covered                           | Covered                         | Planned for Phase 5                                                     |
| `07 Produk Toko`             | Covered                           | Covered                         | Implemented in `ProductSettingsPage` (Phase 2)                          |

---

## Tracked UI design debt

### 1. Change Password screen (`/settings/password`)

- **Wonder Design gap:** Desktop admin sidebars (`03`–`07 Desktop`) include an `"Ubah Kata Sandi"` action button under `PENGELOLA TOKO`, but no artboards exist for the `/settings/password` screen in Desktop or Mobile (Light or Dark).
- **Current implementation:** `AuthPage` with `mode="change"` (`apps/web/src/pages/auth-page.tsx`) renders a `max-w-xl` `Card` inside `AdminLayout` containing current/new/confirm password inputs, the Unicode length hint, password visibility toggle, and a `"Kembali ke ringkasan"` link.
- **Resolution path:** Add `02 Ubah Kata Sandi` Desktop & Mobile (Terang/Gelap) artboards inside the `AdminLayout` workspace frame in Wonder Design, then reconcile spacing/copy if the design differs.

### 2. Mobile `"Aksi Cepat"` ActionSheet & mobile account actions (`Ubah Kata Sandi` / `Keluar`)

- **Wonder Design gap:** Mobile admin artboards (`03`–`07 Mobile`) draw a sticky `"Aksi Cepat"` primary button above the 5-tab bottom bar and hide the desktop sidebar—leaving **no artboard for the opened `"Aksi Cepat"` sheet/drawer** and **no mobile UI placement for `"Ubah Kata Sandi"` or `"Keluar"`**.
- **Current implementation:** `ActionSheet` (`apps/web/src/components/ui/action-sheet.tsx`) uses a native `<dialog closedby="any">` bottom sheet triggered from `AdminLayout` (`apps/web/src/components/admin-layout.tsx`). To prevent mobile admins from being locked out of account controls, the sheet houses **Pengaturan Produk & Toko**, **Ubah Kata Sandi**, **Keluar**, and upcoming Phase 3–5 quick actions.
- **Resolution path:** Design the opened `"Aksi Cepat"` mobile bottom sheet artboard (and confirm whether `Ubah Kata Sandi` and `Keluar` belong inside that sheet or in a dedicated mobile header account menu), then update `ActionSheet` when Phase 3–5 quick-entry dialogs ship.

### 3. Mobile Reset Password artboards (`02 Atur Ulang` Mobile)

- **Wonder Design gap:** `02 Atur Ulang` (`/reset-password`) only has `Desktop Terang` and `Desktop Gelap` artboards; `390px` `Mobile Terang` and `Mobile Gelap` artboards are absent.
- **Current implementation:** `AuthPage` with `mode="reset"` (`apps/web/src/pages/auth-page.tsx`) reuses the same responsive mobile top identity bar, back-link row (`ThemeToggle`), and single-column form container established by `02 Masuk Mobile` and `02 Pemulihan Mobile`.
- **Resolution path:** Add `02 Atur Ulang Mobile Terang` and `02 Atur Ulang Mobile Gelap` artboards in Wonder Design for complete responsive parity.

### 4. Interim Dashboard (`DashboardPage`) & `ComingSoonPage` placeholder

- **Wonder Design gap:** Wonder's `03 Ringkasan` designs the full Phase 7 executive dashboard (period filters, 4 KPI cards, daily cash-inflow chart, `"Unduh CSV"` header button), while `06 Transaksi` shows completed data tables/forms. There are no interim/empty-module designs while Phases 5 and 7 are still unbuilt.
- **Current implementation:**
  - `/dashboard` (`apps/web/src/pages/dashboard-page.tsx`) renders a clean 2-card summary (_Stok Siap Jual Saat Ini_ + _Pengaturan & Akses Cepat_) and omits the non-functional `"Unduh CSV"` header button until Phase 7.
  - `/dashboard/transactions` renders `ComingSoonPage` (`apps/web/src/pages/coming-soon-page.tsx`) so bottom/sidebar navigation never hits dead links (`/dashboard/inventory` renders `InventoryPage` and `/dashboard/harvests` renders `HarvestsPage`).
- **Resolution path:** Temporary debt—retired progressively as Phases 5 and 7 replace `ComingSoonPage` and `DashboardPage` with the full Wonder artboard layouts.

### 5. System, diagnostic & session-guard screens

- **Wonder Design gap:** Wonder covers business user journeys only and omits operational/edge-case screens:
  - Public API health diagnostic screen (`/` `StatusPage`, moving to `/status` in Phase 6).
  - Unmatched route `404` screen (`"Halaman tidak ditemukan"`).
  - `AuthGuard` full-screen session-restoration spinner (`"Memeriksa sesi…"`) and connectivity-failure retry view (`session.status === 'unavailable'`).
  - Lazy-route `<Suspense>` fallback (`RouteFallback` `"Memuat halaman…"`) and initial product-fetch error/retry banner.
- **Current implementation:** Styled in code (`apps/web/src/pages/status-page.tsx`, `apps/web/src/app.tsx`, `apps/web/src/components/auth-guard.tsx`, `apps/web/src/pages/product-settings-page.tsx`) using system tokens (`--background`, `--card`, `--primary`, `Alert`). Note that `StatusPage` retains English diagnostic copy (`lang="en"`) inherited from Phase 0.
- **Resolution path:** Add lightweight utility artboards (`404`, `Offline / Retry`, `Loading Skeleton`) in Wonder Design—and localize or retire `StatusPage` from `/` when Phase 6's `01 Beranda` storefront launches.

### 6. Feedback banners, toast notifications & interactive component states

- **Wonder Design gap:** Wonder's component library (`get_components`) defines only `ButtonPrimary`, `FormUnitField`, and `MetricSummary`, and `00 Sistem Desain Dan Alur` illustrates static buttons, inputs, and status badges. It does not specify:
  - Toast notifications (`sonner` `<Toaster>`).
  - Multi-variant inline `Alert` banners (`default`, `info`, `destructive`, `warning`, `success`) or invalid-link warning states on `/reset-password`.
  - Button secondary variants (`outline`, `ghost`, `link`, `icon`) as formal Wonder components.
  - Desktop collapsed-sidebar layout when clicking the `PanelLeft` header button (`AdminLayout` hides the `260px` `<aside>` completely rather than collapsing to an icon rail).
- **Current implementation:** Implemented in `apps/web/src/components/ui/alert.tsx`, `button.tsx`, `app.tsx` (`<Toaster>`), and `admin-layout.tsx`, reusing the Wonder palette's semantic status variables (`--status-masuk-*`, `--status-kematian-*`, `--status-koreksi-*`).
- **Resolution path:** Promote `Button` variants, `Alert` banners, `Toast`, and collapsed-sidebar behavior into `00 Sistem Desain Dan Alur` and Wonder's component library.

### 7. Phase 3 Inventory dialogs, low-stock banner & filter/pagination states (`/dashboard/inventory`)

- **Wonder Design gap:** `04 Stok` covers the main desktop and mobile ledger view with static 6-row sample data, but has no artboards for:
  - The opened action dialogs/sheets (**Tambah Stok Jual**, **Catat Ikan Mati** with `avgFishPerKg` estimator, and **Koreksi Stok** with `Target Stok Aktual` vs `Penyesuaian (+/-)` mode toggle and mandatory reconciliation notes) or `409 INSUFFICIENT_INVENTORY` form alerts.
  - Low-stock warning `Alert` banner (`availableWeightKg <= lowStockThresholdKg`) and zero-stock `Rata-rata Aktual` fallback (`— kg/ekor`).
  - Opened reason/date-range filter controls, empty ledger state, and pagination bar.
  - Note: `04 Stok` shows `"Unduh CSV"` in the header and ledger toolbar; these buttons remain omitted in code until Phase 7 implements the CSV export endpoints.
- **Current implementation:** Built in `apps/web/src/components/inventory-dialog.tsx` and `apps/web/src/pages/inventory-page.tsx` using `ActionSheet`, `Alert`, `UnitInput`, and `src/index.css` semantic tokens.
- **Resolution path:** Add modal/dialog, empty/low-stock state, and filter-popover artboards to `04 Stok` in Wonder Design, then enable `"Unduh CSV"` in Phase 7.

### 8. Phase 4 Harvest edit/delete dialogs & filter/pagination states (`/dashboard/harvests`)

- **Wonder Design gap:** `05 Panen` covers the main desktop/mobile creation form, summary card, and 3-row table/card list, and `05 Panen Ke Stok` covers the pre-filled manual restock card/sheet, but Wonder Design has no artboards for:
  - The **Edit Catatan Panen** and **Hapus Catatan Panen?** `ActionSheet` confirmation dialogs.
  - The opened period-filter popover (`Bulan Ini`, `Semua Tanggal`, `Hari Ini`, `7 Hari Terakhir`, `30 Hari Terakhir`, custom date range), `Lokasi / Kolam` search input, empty-state card, and 20-row pagination bar.
  - Note: `05 Panen` shows `"Unduh CSV"` in the header and `"CSV"` inside the `Riwayat Panen` card; these buttons remain omitted in code until Phase 7 implements `GET /api/v1/admin/exports/harvests.csv`.
  - Note: `Catatan Panen / Sortir` retains `"(opsional)"` in code for input clarity, and `Buka Form Stok Jual` reuses Phase 3's `InventoryDialog` `ActionSheet` with back-navigation to `/dashboard/harvests` on cancel.
- **Current implementation:** Built in `apps/web/src/components/harvest-dialogs.tsx`, `apps/web/src/pages/harvests-page.tsx`, and `apps/web/src/components/date-range-popover.tsx` using `ActionSheet`, `Alert`, `UnitInput`, native `popover="auto"`, and `src/index.css` tokens.
- **Resolution path:** Add edit/delete `ActionSheet` and filter-popover/empty-state artboards to `05 Panen` in Wonder Design, then enable CSV export buttons in Phase 7.

---

## Backend & infrastructure tech debt

### 1. Reverse-proxy `trust proxy` & distributed rate limiting (`apps/api`)

- **Gap:** `createApp` (`apps/api/src/app.ts`) does not configure `app.set('trust proxy', ...)` yet, and admin routers (`createAdminRouter` in `apps/api/src/middleware/admin-router.ts`) use `express-rate-limit` with its default in-memory store keyed by `req.ip` before `requireAdminAuth`.
- **Impact:**
  - If deployed behind a reverse proxy / load balancer (Nginx, Caddy, Cloudflare, PaaS) without `trust proxy`, `req.ip` resolves to the proxy address for all clients, causing them to share a single rate-limit bucket.
  - If deployed directly without a proxy, `trust proxy` must stay disabled (`false`) so clients cannot spoof `X-Forwarded-For`.
  - Multi-instance deployments do not share in-memory rate-limit counters.
- **Resolution path:** Introduce a validated `TRUST_PROXY` env var (default `false`; set to `1` or trusted proxy CIDRs when behind a reverse proxy), apply `app.set('trust proxy', config.TRUST_PROXY)` in `createApp`, and adopt a shared store (e.g., Redis/PostgreSQL) plus per-admin user rate limiting once deployment topology is finalized.

---

## Guardrails when touching non-Wonder UI

1. **Never introduce off-palette colors or radii:** Bind every code-only component strictly to `src/index.css` tokens (`bg-card`, `border-border`, `rounded-[var(--radius-card)]`, `rounded-[var(--radius-control)]`, status tokens) so both Light (`Warm Stone`) and Dark (`Deep Pond`) modes stay visually seamless alongside Wonder-designed screens.
2. **Preserve `48px` touch targets and `JetBrains Mono` numbers:** Keep `min-h-12` on primary actions/inputs and `font-mono` on numeric metrics even on utility or placeholder views.
3. **Retire entries here as artboards or phases land:** Whenever a Wonder artboard is created or a Phase 3–7 screen replaces a placeholder, remove or update the corresponding item in this file.

---

- [Documentation hub](README.md)
- [Design system & theming](features/design-system.md)
- [Pond-side admin shell](features/admin-shell.md)
- [Development phases](product/development-phases.md)
