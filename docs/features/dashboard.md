# Aquaculture & Business KPI Dashboard + CSV Exports (Phase 7)

Phase 7 transforms `/dashboard` into an executive decision center (`DashboardPage` matching Wonder Design `03 Ringkasan`) and adds streamed UTF-8 BOM CSV bookkeeping exports with spreadsheet formula-injection protection across the Dashboard, mobile `Aksi Cepat`, and individual operational ledgers.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/pool.ts` (`streamPgCursor`), `src/validation/common.ts`, `src/validation/harvest.constants.ts`, `src/validation/dashboard.ts`, `src/services/csv.ts`, `src/repositories/dashboard.repository.ts`, `src/services/dashboard.service.ts`, `src/services/export.service.ts`, `src/controllers/dashboard.controller.ts`, `src/controllers/export.controller.ts`, `src/routes/dashboard.ts`, `src/routes/export.ts`, `src/repositories/transaction.repository.ts`, `src/repositories/harvest.repository.ts`, `src/repositories/inventory.repository.ts`, `src/app.ts`, `src/server.ts` |
| `@fullstack/web` | `src/api/dashboard.ts`, `src/api/exports.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/hooks/use-admin-product.ts`, `src/components/csv-export-menu.tsx`, `src/components/dashboard-charts.tsx`, `src/components/date-range-popover.tsx`, `src/components/admin-layout.tsx`, `src/pages/dashboard-page.tsx`, `src/pages/inventory-page.tsx`, `src/pages/harvests-page.tsx`, `src/pages/transactions-page.tsx`, `src/lib/format.ts`, `src/index.css`                                                                                                               |
| Tests            | `apps/api/tests/dashboard-http.test.ts`, `apps/api/tests/export-http.test.ts`, `apps/api/tests/db/dashboard.test.ts`, `apps/web/tests/dashboard-page.test.tsx`, `apps/web/tests/auth-pages.test.tsx`, `apps/web/tests/inventory-page.test.tsx`, `apps/web/tests/harvests-page.test.tsx`, `apps/web/tests/transactions-page.test.tsx`                                                                                                                                                                                                                                                     |

---

## Module relations & data flow

Phase 7 aggregates across all earlier operational domains without introducing new database tables:

```mermaid
flowchart LR
  P["products (Phase 2)"] --> DS["DashboardService"]
  T["transactions (Phase 5)"] --> DR["DashboardRepository (3 queries)"]
  H["harvests (Phase 4)"] --> DR
  M["inventory_movements (Phase 3)"] --> DR
  DR --> DS --> DC["GET /api/v1/admin/dashboard/summary"]
  DC --> DP["DashboardPage (/dashboard)"]
  DP -- "sets dashboardPeriod" --> CTX["AdminProductContext"]
  CTX --> AL["AdminLayout Header CsvExportMenu & Mobile ActionSheet"]
  T & H & M -- "streamPgCursor (500-row FETCH)" --> ES["ExportService + CsvService"] --> EC["GET /api/v1/admin/exports/*.csv"]
  EC --> DP & INV["InventoryPage"] & HAR["HarvestsPage"] & TX["TransactionsPage"]
```

- **Database read aggregation:** `DashboardRepository.getSummaryAggregates` reads `products` (via `ProductRepository`), `transactions` (`status = 'completed'`), `inventory_movements` (`reason IN ('mortality', 'restock')` using `Asia/Jakarta` calendar boundaries), and `harvests` (`harvest_date`).
- **Shared shell context:** `DashboardPage` syncs its active `{ dateFrom, dateTo }` period to `AdminProductContext.dashboardPeriod` (`src/hooks/use-admin-product.ts`) so desktop header `CsvExportMenu` and mobile `ActionSheet` (`AdminLayout`) export the matching dashboard period while `/dashboard` is active.
- **Filter-parity exports:** Each operational module (`TransactionsPage`, `InventoryPage`, `HarvestsPage`) shares its SQL `WHERE` builder (`buildTransactionWhereClause`, `buildMovementWhereClause`, `buildHarvestWhereClause`) between paginated `list*` queries and `streamForExport`, guaranteeing 1:1 parity between on-screen tables and downloaded CSV files.
- **Shared popover infrastructure:** `usePopover` (`src/hooks/use-popover.ts`) centralizes native `popover="auto"` detection, conditional `@oddbird/popover-polyfill` loading, `Escape`/outside-click fallbacks, and trigger focus restoration across `CsvExportMenu` and `DateRangePopover`.

---

## API contract

All routes mount via `createAdminRouter` (`express-rate-limit`, `requireCsrf`, `requireAdminAuth`, `Cache-Control: no-store`), and [app.ts](../../apps/api/src/app.ts) sets `X-Content-Type-Options: nosniff` globally.

### 1. Executive KPI summary — `GET /api/v1/admin/dashboard/summary`

Query parameters: `dateFrom?` (`YYYY-MM-DD`), `dateTo?` (`YYYY-MM-DD`).

- Defaults to the last 7 days in `Asia/Jakarta` when omitted.
- Validates `>= 1970-01-01` (`MIN_DASHBOARD_DATE`), `<= today` in `Asia/Jakarta` (`validatePastOrTodayJakartaDate`), `dateFrom <= dateTo` (`validateDateRange`), and a maximum span of `1827` days / 5 years (`MAX_DASHBOARD_SPAN_DAYS`) in both Joi (`dashboardSummaryQuerySchema`) and `DashboardService.resolvePeriodBounds` (`400 VALIDATION_ERROR`).
- Executes **3 single-scan PostgreSQL queries** in parallel (`GROUPING SETS ((pickup_method), (transaction_date))` on `transactions`, `FILTER (WHERE reason = ...)` on `inventory_movements`, and a single aggregate scan on `harvests`):
  - **`stockSnapshot`**: Live `availableWeightKg`, `availableFishCount`, `lowStockThresholdKg`, `isLowStock` (`availableWeightKg <= lowStockThresholdKg`), and `currentPricePerKgIdr`.
  - **`sales`**: Aggregates strictly from `status = 'completed'` transactions (`completedCount`, `totalCashInflowIdr`, `totalSoldWeightKg`, `totalSoldFishCount`, `BigInt`-rounded `avgRealizedPricePerKgIdr`), `pickupBreakdown` (`Ambil di Toko`, `COD`, `Diantar` with largest-remainder count percentages), and `cashInflowSeries` auto-bucketed in $O(D)$ by span length (`≤ 14` days → `day`, `15–90` days → `week`, `> 90` days → `month` using safe integer/UTC-year iteration).
  - **`mortality`**: Aggregates `inventory_movements` (`reason = 'mortality'`) using `Asia/Jakarta` day boundaries (`eventCount`, `mortalityWeightKg`, `mortalityFishCount`, and `BigInt`-rounded `estimatedMortalityLossIdr = mortalityWeightKg × currentPricePerKgIdr`).
  - **`harvestVsRestock`**: Side-by-side comparison of pond harvests (`harvests.harvest_date`) against manual stock additions (`inventory_movements` `reason = 'restock'` in `Asia/Jakarta` day boundaries).

### 2. Streamed accountant-ready CSV exports — `/api/v1/admin/exports/*.csv`

- `GET /api/v1/admin/exports/transactions.csv?dateFrom&dateTo&pickupMethod&status`
- `GET /api/v1/admin/exports/harvests.csv?dateFrom&dateTo&pondLocation` (`pondLocation` capped at `MAX_POND_LOCATION_LENGTH = 120`)
- `GET /api/v1/admin/exports/inventory-movements.csv?reason&dateFrom&dateTo`

Streaming & security guarantees:

- **PostgreSQL cursor streaming (`streamPgCursor`):** Opens a `BEGIN READ ONLY` transaction and `NO SCROLL CURSOR` fetching `500` rows per batch, yielding chunks directly to Express `res.write(...)` with `drain` backpressure and cleaning up cursors/clients if the HTTP client disconnects early.
- **Headers & CORS:** Sets `Content-Type: text/csv; charset=utf-8`, sanitized `Content-Disposition: attachment; filename="..."` (exposed via CORS `exposedHeaders`), `X-Content-Type-Options: nosniff`, and `Cache-Control: no-store`.
- **Excel/Sheets safety:** Prepends UTF-8 BOM `\uFEFF`, formats RFC 4180 comma quoting (`"` → `""`), keeps numeric columns unprefixed for summing, and neutralizes spreadsheet formula-injection prefixes (`/^[ \t\r\n]*[=+\-@\t\r]/`) on free-text columns by prepending `'`.

---

## Frontend UI

- **`/dashboard` (`DashboardPage`):**
  - Period selector (`Hari Ini`, `7 Hari`, `30 Hari`, `Bulan Ini`, `Kustom`) syncing `todayYmd` across midnight and tracking `resolvedSummary` together with its `subtitle` so failed preset switches never desynchronize displayed cards and chart subtitles.
  - Responsive `Alert` banners (`flex-col sm:flex-row`) for fetch retries and low-stock warnings (`<= lowStockThresholdKg`).
  - 4 KPI cards (**Total Kas Masuk**, **Ikan Terjual**, **Stok Siap Jual Saat Ini**, **Kematian Ikan (Kerugian)**), `PickupMethodCard`, `HarvestVsRestockCard`, and 4 Pond-Side quick action buttons (`Catat Ikan Mati` disabled at zero stock, falling back to `AdminProductContext` while summary loads).
  - **`CashInflowTrendCard` (`dashboard-charts.tsx`):** Accessible `<button type="button">` trend bars (`min-w-11`, `aria-pressed`) with interactive tap/focus `aria-live="polite"` readout and an `sr-only` semantic `<table>` alternative.
- **CSV Menus & Client Download (`AdminLayout`, `CsvExportMenu`, `api/exports.ts`):**
  - Desktop top-right header renders `CsvExportMenu` (`data-align="end"`, restoring focus to trigger on download) only on `/dashboard` (per Wonder `03 Ringkasan Desktop`).
  - Mobile renders CSV buttons strictly inside `"Aksi Cepat"` `ActionSheet` (`<h2>Unduh CSV</h2>`, closing the sheet on successful export, per Wonder `03 Aksi Cepat Mobile`).
  - Operational sub-pages (`/dashboard/transactions`, `/dashboard/inventory`, `/dashboard/harvests`) expose contextual CSV download buttons passing their active filters (kept outside `<search>` on `HarvestsPage`).
  - `downloadCsvExport` uses a `60_000` ms timeout and defers `URL.revokeObjectURL` (`1000` ms) to avoid premature blob revocation in WebKit/Safari.

---

## Verification

```sh
npm run format
npm run check
npm run test:db
```

---

- [Documentation hub](../README.md)
- [Pond-side admin shell](admin-shell.md)
- [Sellable inventory ledger](inventory.md)
- [Pond harvest operational notes](harvests.md)
- [Sales transactions](transactions.md)
- [Technical debt](../tech-debt.md)
