# Sales Transactions, Atomic Stock Deduction, Void & WA Receipt (Phase 5)

Sales transactions (`transactions`) record completed off-site Gurame sales (`transactionDate`, `fishCount`, `weightKg`, `pricePerKgIdr`, server-computed `cashInflowIdr`, `pickupMethod`, `buyerName`, and `notes`), atomically deduct sellable stock via `inventory_movements` (`reason = 'sale'`), support safe mistake recovery via **Void** (`status = 'voided'` + `'void_reversal'` stock restoration), and format 1-click Bahasa Indonesia WhatsApp receipts.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/migrations/1795132800005_transactions.ts`, `src/db/pool.ts`, `src/validation/transaction.ts`, `src/validation/common.ts`, `src/middleware/error-handler.ts`, `src/middleware/admin-router.ts`, `src/repositories/transaction.repository.ts`, `src/repositories/product.repository.ts`, `src/repositories/inventory.repository.ts`, `src/services/transaction.service.ts`, `src/controllers/transaction.controller.ts`, `src/routes/transaction.ts`, `src/app.ts`, `src/server.ts` |
| `@fullstack/web` | `src/api/transaction.ts`, `src/api/exports.ts`, `src/api/error.ts`, `src/hooks/use-csv-export.ts`, `src/hooks/use-popover.ts`, `src/components/transaction-form.tsx`, `src/components/transaction-dialogs.tsx`, `src/pages/transactions-page.tsx`, `src/components/inventory-dialog.tsx`, `src/components/date-range-popover.tsx`, `src/components/ui/button.tsx`, `src/lib/format.ts`, `src/app.tsx`, `src/components/admin-layout.tsx`, `src/index.css`                                 |
| Tests            | `apps/api/tests/transaction-http.test.ts`, `apps/api/tests/db/transaction.test.ts`, `apps/web/tests/transactions-page.test.tsx`                                                                                                                                                                                                                                                                                                                                                           |

---

## Database schema & ledger relations

Migration `1795132800005_transactions.ts` creates the `transactions` table and links `inventory_movements.transaction_id`:

### `transactions`

| Column             | Type            | Constraints & purpose                                                                                                 |
| ------------------ | --------------- | --------------------------------------------------------------------------------------------------------------------- |
| `id`               | `uuid`          | Primary key                                                                                                           |
| `product_id`       | `uuid`          | `NOT NULL REFERENCES products(id) ON DELETE RESTRICT`                                                                 |
| `transaction_date` | `date`          | `NOT NULL` (`YYYY-MM-DD`, validated `<= today` WIB)                                                                   |
| `fish_count`       | `integer`       | `NOT NULL CHECK (fish_count > 0)`                                                                                     |
| `weight_kg`        | `numeric(10,2)` | `NOT NULL CHECK (weight_kg > 0)`                                                                                      |
| `price_per_kg_idr` | `bigint`        | `NOT NULL CHECK (price_per_kg_idr > 0)`                                                                               |
| `cash_inflow_idr`  | `bigint`        | `NOT NULL CHECK (cash_inflow_idr >= 0)` (server-computed)                                                             |
| `pickup_method`    | `text`          | `NOT NULL CHECK (pickup_method IN ('pickup_at_store', 'cod', 'deliver'))`                                             |
| `buyer_name`       | `text`          | `NOT NULL DEFAULT '' CHECK (length(buyer_name) <= 120)`                                                               |
| `notes`            | `text`          | `NOT NULL DEFAULT '' CHECK (length(notes) <= 1000)`                                                                   |
| `status`           | `text`          | `NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided'))`                                              |
| `void_reason`      | `text`          | Nullable when `completed`; `NOT NULL`, non-blank (`length(btrim(void_reason)) > 0`), and `<= 500` chars when `voided` |
| `voided_at`        | `timestamptz`   | Null when `completed`; `NOT NULL` when `voided`                                                                       |
| `voided_by`        | `uuid`          | `REFERENCES users(id) ON DELETE RESTRICT`; null when `completed`, `NOT NULL` when `voided`                            |
| `created_by`       | `uuid`          | `NOT NULL REFERENCES users(id) ON DELETE RESTRICT`                                                                    |
| `created_at`       | `timestamptz`   | `DEFAULT now()`                                                                                                       |

Indexes on `(transaction_date DESC, created_at DESC, id DESC)` and `(status, transaction_date DESC, created_at DESC, id DESC)` support period/status filtering and stable pagination.

### Relations to `products` & `inventory_movements`

- **Foreign key (`inventory_movements_transaction_id_fkey`):** Links `inventory_movements.transaction_id` to `transactions(id) ON DELETE RESTRICT NOT VALID`. Using `NOT VALID` preserves any pre-existing unlinked `sale`/`void_reversal` rows from earlier development cycles while enforcing referential integrity on all new inserts and updates.
- **Reason/link check (`inventory_movements_transaction_reason_chk`):** Enforces that `transaction_id IS NOT NULL` when `reason IN ('sale', 'void_reversal')` and `transaction_id IS NULL` for manual movements (`restock`, `mortality`, `correction`).
- **One movement per reason (`inventory_movements_transaction_reason_uidx`):** Partial `UNIQUE` index on `(transaction_id, reason) WHERE transaction_id IS NOT NULL` guarantees at most one `'sale'` movement and one `'void_reversal'` movement per transaction.
- **Rollback guard (`down()`):** Drops leftover `inventory_movements_transaction_id_idx` on upgrade and refuses `down()` whenever `EXISTS (SELECT 1 FROM transactions)` so active transaction rows and linked movements (`ON DELETE RESTRICT`) cannot be silently dropped, while permitting clean rollbacks when `transactions` is empty.

---

## Concurrency, precision & atomic guarantees

- **BigInt whole-Rupiah inflow:** Both server (`TransactionService`) and live client preview (`calculateCashInflowIdr` in `apps/web/src/lib/format.ts`) compute `cashInflowIdr` from integer weight hundredths via `(BigInt(weightHundredths) * BigInt(pricePerKgIdr) + 50n) / 100n`, avoiding floating-point multiplication overflow beyond `Number.MAX_SAFE_INTEGER`.
- **Atomic sale creation (`TransactionService.createTransaction`):** Opens a single `transaction(pool, ...)` client, locks the primary `products` row via `findPrimaryAdminForUpdate()`, verifies non-negative resulting `available_weight_kg` and `available_fish_count`, inserts the `transactions` row, and delegates stock deduction + `'sale'` ledger insertion to `InventoryRepository.insertMovementAndUpdateStock`. On stock shortfall, it rolls back completely and throws `409 INSUFFICIENT_INVENTORY` with field-level `details` (`body.weightKg`, `body.fishCount`) and `meta: { availableWeightKg, availableFishCount }`.
- **Atomic void recovery (`TransactionService.voidTransaction`):** Locks the transaction (`TransactionRepository.findByIdForUpdate`) and product (`ProductRepository.findByIdForUpdate`), throws `404 TRANSACTION_NOT_FOUND` if missing or `409 ALREADY_VOIDED` if already voided, verifies stock capacity bounds (`MAX_WEIGHT_HUNDREDTHS`, `MAX_FISH_COUNT`), trims `voidReason`, sets `status = 'voided'`, restores exact `weightKg` and `fishCount` to `products`, and appends a `'void_reversal'` movement.

---

## API contract (`/api/v1/admin/transactions`)

All endpoints mount via `createAdminRouter` (`express-rate-limit` returning `429 RATE_LIMITED`, `requireCsrf`, `requireAdminAuth`, and `Cache-Control: no-store`):

- **`POST /api/v1/admin/transactions`**: Validates `{ transactionDate, fishCount, weightKg, pricePerKgIdr, pickupMethod, buyerName?, notes? }` (rejecting unknown keys and dates after `Asia/Jakarta` today, capping `pricePerKgIdr` at `1_000_000_000`, and allowing weights with up to 2 decimal places). Returns `201` with `{ data: { transaction, product, movement, message } }`.
- **`GET /api/v1/admin/transactions`**: Single-CTE query filtering by `dateFrom?`, `dateTo?`, `pickupMethod?`, and `status?`, ordered by `transaction_date DESC, created_at DESC, id DESC` with `page` clamped to `totalPages` (`limit` default `20`, max `100`). Ranks filtered rows before joining `users` (`createdByName`, `voidedByName`) only for the paged slice, and returns `summary: { completedCount, totalCashInflowIdr, totalSoldWeightKg, totalSoldFishCount }` computed solely from matching `'completed'` transactions (`200`).
- **`POST /api/v1/admin/transactions/:id/void`**: Validates UUID `:id` and non-blank `{ voidReason }` (`1`–`500` chars). Returns `200` with `{ data: { transaction, product, movement, message } }`, or `404 TRANSACTION_NOT_FOUND` / `409 ALREADY_VOIDED`.

---

## Frontend UI (`/dashboard/transactions`)

`TransactionsPage` (`apps/web/src/pages/transactions-page.tsx`) splits quick entry and dialogs into `TransactionForm` (`apps/web/src/components/transaction-form.tsx`) and `transaction-dialogs.tsx`:

- **Pond-Side entry form (`TransactionForm`):**
  - Focuses `Tanggal Transaksi` when navigated via `/dashboard/transactions?action=create` (for example from mobile `ActionSheet` `"Catat Transaksi"`), defaults to today in `Asia/Jakarta` and syncs across midnight if unedited.
  - Pre-fills `Harga per Kg` from `product.pricePerKgIdr` until edited (`priceOverride`) with a persistent `"Reset ke harga produk"` helper, normalizes decimals (`.` → `,`), validates on blur, renders `Total Kas Masuk` live, and uses a native `<fieldset>`/`<legend>` radio group for `pickupMethod` (`Ambil di Toko`, `COD`, `Diantar`).
  - Displays live remaining stock badges (`availableWeightKg kg`, `availableFishCount ekor`). When input or a `409 INSUFFICIENT_INVENTORY` response exceeds stock, links inputs via `aria-describedby` to an inline warning `Alert` offering one-tap **Tambah Stok** and **Koreksi Stok** buttons that open Phase 3's `InventoryDialog` modal, update `useAdminProduct()`, and clear stale stock errors without discarding entered transaction fields.
- **Summary, filters, CSV export & list (`Daftar Transaksi`):**
  - Displays the `Total Kas Masuk Selesai` summary card (`completedCount`, `ekor • kg`) above the filter toolbar.
  - Defaults `DateRangePopover` to **7 Hari Terakhir**, paired with `pickupMethod` and `status` `<select>` filters (`text-base md:text-sm` mobile typography) and an **Unduh CSV** toolbar button calling `GET /api/v1/admin/exports/transactions.csv` via `TransactionRepository.streamForExport` (`buildTransactionWhereClause` parity).
  - Renders a captioned, keyboard-scrollable desktop table at `lg:` and `<dl>` stacked list cards (`<ul>`/`<li>`) below `lg:`.
- **WhatsApp receipt & Void dialogs (`transaction-dialogs.tsx`):**
  - Completed rows expose **Salin Struk WA** (copies directly or opens `WhatsappReceiptDialog` on clipboard failure) and **Batalkan** (`VoidTransactionDialog`). Voided rows intentionally hide **Salin Struk WA** and display `"Stok dipulihkan"` + `voidReason` instead.
  - After saving a transaction, `WhatsappReceiptDialog` opens automatically with `*STRUK PEMBELIAN — USAHA GURAME*` (omitting `createdAt` WIB time when `transactionDate` is backdated), `Copy`/`Check` feedback, and a polite `role="status"` live region.
  - `VoidTransactionDialog` uses `variant="destructive"`, locks dismissal while submitting, triggers a list + product refresh on `409 ALREADY_VOIDED`, updates `AdminProductContext`, and restores focus to `#transactions-list-heading` upon confirmation.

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
- [Product & store settings](product-settings.md)
- [Technical debt](../tech-debt.md)
