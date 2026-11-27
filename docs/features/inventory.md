# Sellable Inventory Ledger & Adjustments (Phase 3)

Sellable inventory lets Admins explicitly control ready-to-sell Gurame stock (`available_weight_kg` and `available_fish_count`) through manual stock additions (`restock`), fish death records (`mortality`), and stock reconciliations (`correction`), backed by an immutable `inventory_movements` ledger.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                               |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/migrations/1795132800003_inventory_movements.ts`, `src/db/pool.ts`, `src/validation/inventory.ts`, `src/validation/common.ts`, `src/middleware/admin-router.ts`, `src/repositories/inventory.repository.ts`, `src/services/inventory.service.ts`, `src/controllers/inventory.controller.ts`, `src/routes/inventory.ts`      |
| `@fullstack/web` | `src/api/inventory.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/date-range-popover.tsx`, `src/components/inventory-dialog.tsx`, `src/pages/inventory-page.tsx`, `src/lib/format.ts`, `src/components/admin-layout.tsx`, `src/pages/dashboard-page.tsx` |
| Tests            | `apps/api/tests/inventory-http.test.ts`, `apps/api/tests/db/inventory.test.ts`, `apps/web/tests/inventory-page.test.tsx`                                                                                                                                                                                                            |

---

## Database schema (`inventory_movements`)

Migration `1795132800003_inventory_movements.ts` creates the append-only `inventory_movements` table:

| Column               | Type            | Constraints & purpose                                                                                                                                                  |
| -------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `uuid`          | Primary key                                                                                                                                                            |
| `product_id`         | `uuid`          | `NOT NULL REFERENCES products(id) ON DELETE RESTRICT`                                                                                                                  |
| `transaction_id`     | `uuid`          | Nullable FK added by Phase 5 (`1795132800005_transactions.ts`) → `transactions(id) ON DELETE RESTRICT NOT VALID`; `NOT NULL` iff `reason IN ('sale', 'void_reversal')` |
| `reason`             | `text`          | `restock`, `mortality`, `correction`, `sale`, or `void_reversal`                                                                                                       |
| `delta_weight_kg`    | `numeric(10,2)` | Signed weight change (`+` for `restock`/`void_reversal`, `-` for `mortality`/`sale`)                                                                                   |
| `delta_fish_count`   | `integer`       | Signed headcount change matching `reason` direction rules                                                                                                              |
| `balance_weight_kg`  | `numeric(10,2)` | Post-movement `products.available_weight_kg` snapshot (`>= 0`)                                                                                                         |
| `balance_fish_count` | `integer`       | Post-movement `products.available_fish_count` snapshot (`>= 0`)                                                                                                        |
| `notes`              | `text`          | `DEFAULT ''`, up to `500` characters                                                                                                                                   |
| `created_by`         | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`                                                                                                                     |
| `created_at`         | `timestamptz`   | `DEFAULT now()`                                                                                                                                                        |

Indexes on `(product_id, created_at DESC, id DESC)` and `(product_id, reason, created_at DESC, id DESC)` support fast paginated filtering, and Phase 5 adds partial unique index `inventory_movements_transaction_reason_uidx` on `(transaction_id, reason) WHERE transaction_id IS NOT NULL` alongside `inventory_movements_transaction_reason_chk` so each sale transaction records at most one `'sale'` movement and one `'void_reversal'` movement.

### Cross-module reuse

- `InventoryRepository.insertMovementAndUpdateStock` and `InventoryService.recordMovement` share transactional balance updates across manual ledger actions and [Sales transactions](transactions.md).
- `InventoryRepository.streamForExport` shares `buildMovementWhereClause` with `listByProduct` so [KPI dashboard & CSV exports](dashboard.md) (`inventory-movements.csv`) matches on-screen ledger filters.
- `InventoryDialog` (`apps/web/src/components/inventory-dialog.tsx`) is reused inline by `TransactionsPage` when a sale entry triggers an insufficient-stock adjustment (**Tambah Stok** / **Koreksi Stok**).

---

## Concurrency & precision guarantees

- **Row-level locking (`SELECT ... FOR UPDATE`):** `InventoryService.recordMovement` uses `transaction(pool, ...)` (`src/db/pool.ts`) to open a PostgreSQL transaction, lock the primary `products` row (`findPrimaryAdminForUpdate()`), validate non-negative balances, update `products.available_weight_kg` and `products.available_fish_count`, and insert the `inventory_movements` row before `COMMIT` (rolling back safely on error).
- **Exact hundredths arithmetic:** Both backend (`toWeightHundredths`) and frontend (`parseDecimalToHundredths`, `numberToHundredths`) compute weight deltas in integer hundredths, and both Joi (`validateMaxTwoDecimals`) and UI validation (`hasMoreThanTwoDecimals`) reject inputs with more than 2 decimal places instead of silently rounding.
- **Insufficient stock guard:** Any deduction that would push `available_weight_kg < 0` or `available_fish_count < 0` rolls back cleanly and throws `409 INSUFFICIENT_INVENTORY` with the remaining stock balance in Bahasa Indonesia.

---

## API contract (`/api/v1/admin/inventory`)

All endpoints enforce `createAdminRouter` (`express-rate-limit` defaulting to `120` requests/minute returning `429 RATE_LIMITED`, `requireCsrf`, `requireAdminAuth`, and `Cache-Control: no-store`).

### 1. Record manual movement — `POST /api/v1/admin/inventory/movements`

- `restock`: `{ reason: 'restock', weightKg (> 0), fishCount (int > 0), notes? }`
- `mortality`: `{ reason: 'mortality', weightKg (> 0), fishCount (int > 0), notes? }` (converted to negative deltas on the server)
- `correction`: `{ reason: 'correction', deltaWeightKg, deltaFishCount, notes }` (at least one delta must be non-zero; `notes` is mandatory, up to `500` characters)

Returns `201` with `{ data: { product, movement, message } }`.

### 2. List movement ledger — `GET /api/v1/admin/inventory/movements`

Query parameters: `reason?`, `dateFrom?` (`YYYY-MM-DD`), `dateTo?` (`YYYY-MM-DD`), `page` (default `1`), `limit` (default `20`, max `100`).

- Date filters (`dateFrom` and `dateTo`) are evaluated against `Asia/Jakarta` (`UTC+7`) calendar day boundaries.
- Returns `200` with `{ data: { movements, pagination: { page, limit, total, totalPages } } }`.

---

## Frontend UI (`/dashboard/inventory`)

`InventoryPage` (`apps/web/src/pages/inventory-page.tsx`) implements Wonder Design (`04 Stok Desktop/Mobile Terang/Gelap`):

- **Summary cards & alerts:** Displays **Berat Siap Jual**, **Jumlah Ikan Hidup**, and **Rata-rata Aktual** (`— kg/ekor` with product reference when `0`), plus a low-stock warning `Alert` whenever `availableWeightKg <= lowStockThresholdKg`. **Catat Ikan Mati** (and `?action=mortality`) is disabled whenever `availableWeightKg <= 0 || availableFishCount <= 0`.
- **Responsive action dialogs (`InventoryDialog`):** Native `<dialog>` modals/sheets (`ActionSheet`) for **Tambah Stok Jual**, **Catat Ikan Mati** (with a one-tap `avgFishPerKg` weight estimator), and **Koreksi Stok** (with `aria-pressed` segmented mode controls for **Target Stok Aktual** and **Penyesuaian (+/-)** plus mandatory reconciliation notes). Dialogs focus the primary input via `autoFocus`, prevent dismissal (`dismissible={!submitting}`) while saving, normalize `.` to `,` on blur and submit (`normalizeDecimalDisplay`), guard live previews against invalid signs, call `reload()` on `409 INSUFFICIENT_INVENTORY` so stale stock snapshots refresh, display an optional harvest reference banner when opened from `/dashboard/harvests`, and return to `location.state.returnTo` (`/dashboard/harvests`) when closed or cancelled without saving.
- **Live shell sync & quick actions:** Successful mutations call `setProduct(result.product)` on `useAdminProduct()` so the header stock pill updates instantaneously. Mobile `"Aksi Cepat"` shortcuts link directly via `/dashboard/inventory?action=restock|mortality|correction`.
- **Ledger & CSV export:** Filterable by reason and a shared `Asia/Jakarta` `DateRangePopover` (`usePopover`, `popover="auto"`, conditional `@oddbird/popover-polyfill`, and `@supports` CSS Anchor Positioning fallback) with presets and custom range validation, paired with a contextual **Unduh CSV** toolbar button calling `GET /api/v1/admin/exports/inventory-movements.csv` with the active filters. Renders a keyboard-scrollable 7-column table (`tabIndex={0}`, `role="region"`, `scope="col"`, `[overflow-wrap:anywhere]` on notes) at `lg:` and stacked record cards below `lg:` with 20-row pagination.

---

## Verification

```sh
npm run format
npm run check
npm run test:db
```

---

- [Documentation hub](../README.md)
- [KPI dashboard & CSV exports](dashboard.md)
- [Sales transactions](transactions.md)
- [Technical debt](../tech-debt.md)
