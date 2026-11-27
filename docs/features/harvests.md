# Pond Harvest Operational Notes (Phase 4)

Pond harvest logs (`harvests`) record operational pond harvests (`harvestDate`, `fishCount`, `weightKg`, `pondLocation`, and sorting/condition `notes`) completely decoupled from sellable inventory (`products` and `inventory_movements`).

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@fullstack/api` | `src/db/migrations/1795132800004_harvests.ts`, `src/db/pool.ts`, `src/validation/harvest.ts`, `src/validation/harvest.constants.ts`, `src/validation/common.ts`, `src/middleware/admin-router.ts`, `src/repositories/harvest.repository.ts`, `src/services/harvest.service.ts`, `src/controllers/harvest.controller.ts`, `src/routes/harvest.ts` |
| `@fullstack/web` | `src/api/harvest.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/date-range-popover.tsx`, `src/components/harvest-dialogs.tsx`, `src/pages/harvests-page.tsx`, `src/components/inventory-dialog.tsx`, `src/pages/inventory-page.tsx`, `src/lib/format.ts`              |
| Tests            | `apps/api/tests/harvest-http.test.ts`, `apps/api/tests/db/harvest.test.ts`, `apps/web/tests/harvests-page.test.tsx`, `apps/web/tests/inventory-page.test.tsx`                                                                                                                                                                                    |

---

## Database schema (`harvests`)

Migration `1795132800004_harvests.ts` creates the standalone `harvests` table:

| Column          | Type            | Constraints & purpose                               |
| --------------- | --------------- | --------------------------------------------------- |
| `id`            | `uuid`          | Primary key                                         |
| `harvest_date`  | `date`          | `NOT NULL` (`YYYY-MM-DD`, validated `<= today` WIB) |
| `fish_count`    | `integer`       | `NOT NULL CHECK (fish_count > 0)`                   |
| `weight_kg`     | `numeric(10,2)` | `NOT NULL CHECK (weight_kg > 0)`                    |
| `pond_location` | `text`          | `NOT NULL DEFAULT '' CHECK (length <= 120)`         |
| `notes`         | `text`          | `NOT NULL DEFAULT '' CHECK (length <= 1000)`        |
| `created_by`    | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`  |
| `updated_by`    | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`  |
| `created_at`    | `timestamptz`   | `DEFAULT now()`                                     |
| `updated_at`    | `timestamptz`   | `DEFAULT now()`                                     |

An index on `(harvest_date DESC, created_at DESC, id DESC)` orders harvest logs consistently across pagination, and a `GIN (pond_location gin_trgm_ops)` index is created when `pg_trgm` is available.

---

## API contract (`/api/v1/admin/harvests`)

All endpoints enforce `createAdminRouter` (`express-rate-limit` defaulting to `120` requests/minute returning `429 RATE_LIMITED`, `requireCsrf`, `requireAdminAuth`, and `Cache-Control: no-store`). None of these endpoints modify `products` or `inventory_movements`.

- **`POST /api/v1/admin/harvests`**: Validates `{ harvestDate, fishCount, weightKg, pondLocation?, notes? }` (rejects future dates relative to `Asia/Jakarta` today and weights with `> 2` decimal places). Sets `created_by` and `updated_by` to the authenticated admin, and returns `201` with `{ data: { harvest, message } }`.
- **`GET /api/v1/admin/harvests`**: Single-CTE query ordered by `harvest_date DESC, created_at DESC, id DESC`, supporting `dateFrom`, `dateTo`, `pondLocation` (case-insensitive `ILIKE` with wildcard escaping), `page` (default `1`, clamped to `totalPages`), and `limit` (default `20`, max `100`). Returns `200` with `{ data: { harvests, summary: { totalHarvestedWeightKg, totalHarvestedFishCount }, pagination } }`.
- **`PUT /api/v1/admin/harvests/:id`**: Updates an existing harvest record and `updated_by` (`404 HARVEST_NOT_FOUND` if missing). Returns `200` with `{ data: { harvest, message } }`.
- **`DELETE /api/v1/admin/harvests/:id`**: Deletes a harvest record (`404 HARVEST_NOT_FOUND` if missing). Returns `200` with `{ data: { deletedId, message } }`.

---

## Frontend UI (`/dashboard/harvests` & Restock shortcut)

`HarvestsPage` (`apps/web/src/pages/harvests-page.tsx`) implements Wonder Design (`05 Panen` and `05 Panen Ke Stok`):

- **Decoupled banner & quick-entry form:** Displays the informational `Alert`, followed by **Catat Panen Baru** (`Tanggal Panen` defaulting to today WIB and syncing across midnight, `Jumlah Ikan Dipanen`, `Total Berat Panen` with live `~X,XX ekor/kg` estimate, optional `Lokasi / Nama Kolam`, and `Catatan Panen / Sortir`).
- **Period summary, filters & CSV export (`Riwayat Panen`):** Defaults to **Bulan Ini** (`Asia/Jakarta` calendar month), displaying period totals (`ekor • kg`), a `<search>` landmark enclosing the shared `DateRangePopover` (`usePopover`, `popover="auto"`, conditional `@oddbird/popover-polyfill`, and CSS Anchor Positioning `@supports` fallbacks) and debounced `Lokasi / Kolam` input with a `44px` clear button, plus an adjacent **CSV** (`aria-label="Unduh CSV riwayat panen"`) export button outside `<search>` calling `GET /api/v1/admin/exports/harvests.csv` via `HarvestRepository.streamForExport` (`buildHarvestWhereClause` parity).
- **Edit, Delete & Manual Restock shortcut:** Each desktop row (`min-h-12` action buttons in a single captioned table) and mobile `< lg` `divide-y` card renders **Buka Form Stok Jual** (navigating to `/dashboard/inventory?action=restock&notes=...&harvestWeight=...&harvestFish=...` with `state: { returnTo: '/dashboard/harvests' }` so `InventoryDialog` pre-fills only the origin note, displays the harvest reference `Alert`, and returns to `/dashboard/harvests` if closed/cancelled), plus **Edit** (`EditHarvestDialog`) and **Hapus** (`DeleteHarvestDialog`) `ActionSheet` dialogs with `.sr-only` row labels and focus restoration to `#harvest-history-heading` after deletion.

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
- [Sellable inventory ledger](inventory.md)
- [Technical debt](../tech-debt.md)
