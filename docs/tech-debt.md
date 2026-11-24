# Front-End UI Tech Debt (Wonder Design Coverage Gaps)

This document tracks **Front-End UI design debt**: screens, responsive breakpoints, overlays, and component states implemented in `@fullstack/web` (`apps/web/src/`) that **do not have a corresponding artboard or component specification in Wonder Design** (`Capstone Project Front-End UI`).

Whenever designers update the Wonder file or developers touch these UI surfaces, consult this list so code-first UI remains aligned with the [Warm Stone + Deep Pond Emerald design system](features/design-system.md) until official artboards are added.

---

## Baseline: What Wonder Design currently covers

The `Capstone Project Front-End UI` Wonder file currently contains **39 artboards** and **3 reusable library components** (`ButtonPrimary`, `FormUnitField`, `MetricSummary`):

| Canvas group                | Desktop (`1440px`) Terang / Gelap | Mobile (`390px`) Terang / Gelap | Notes                                                               |
| --------------------------- | --------------------------------- | ------------------------------- | ------------------------------------------------------------------- |
| `00 Sistem Desain Dan Alur` | Reference sheet (`1440px`)        | —                               | Typography, light/dark swatches, status badges                      |
| `01 Beranda` & `Stok Habis` | Covered                           | Covered                         | Planned for Phase 6 storefront                                      |
| `02 Masuk` (`/login`)       | Covered                           | Covered                         | Implemented in `AuthPage mode="login"`                              |
| `02 Pemulihan` (`/forgot`)  | Covered                           | Covered                         | Implemented in `AuthPage mode="forgot"`                             |
| `02 Atur Ulang` (`/reset`)  | Covered                           | **Missing**                     | Mobile layout extrapolated in code                                  |
| `03 Ringkasan`              | Covered (Phase 7 KPI state)       | Covered (Phase 7 KPI state)     | No Phase 2 empty/interim state in Wonder                            |
| `04 Stok`                   | Covered                           | Covered                         | Implemented in `InventoryPage` (Phase 3); dialogs/alerts code-first |
| `05 Panen`                  | Covered                           | Covered                         | Planned for Phase 4                                                 |
| `06 Transaksi`              | Covered                           | Covered                         | Planned for Phase 5                                                 |
| `07 Produk Toko`            | Covered                           | Covered                         | Implemented in `ProductSettingsPage` (Phase 2)                      |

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

### 4. Interim Dashboard (`DashboardPage`) & `ComingSoonPage` placeholders

- **Wonder Design gap:** Wonder's `03 Ringkasan` designs the full Phase 7 executive dashboard (period filters, 4 KPI cards, daily cash-inflow chart, `"Unduh CSV"` header button), while `05 Panen` and `06 Transaksi` show completed data tables/forms. There are no interim/empty-module designs while Phases 4–7 are still unbuilt.
- **Current implementation:**
  - `/dashboard` (`apps/web/src/pages/dashboard-page.tsx`) renders a clean 2-card summary (_Stok Siap Jual Saat Ini_ + _Pengaturan & Akses Cepat_) and omits the non-functional `"Unduh CSV"` header button until Phase 7.
  - `/dashboard/harvests` and `/dashboard/transactions` render `ComingSoonPage` (`apps/web/src/pages/coming-soon-page.tsx`) so bottom/sidebar navigation never hits dead links (`/dashboard/inventory` now renders `InventoryPage`).
- **Resolution path:** Temporary debt—retired progressively as Phases 4, 5, and 7 replace `ComingSoonPage` and `DashboardPage` with the full Wonder artboard layouts.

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
