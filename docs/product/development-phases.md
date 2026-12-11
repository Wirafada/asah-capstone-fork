# Development phases and project success roadmap

This document translates [Product knowledge](product-knowledge.md) into a step-by-step fullstack execution roadmap, database blueprint, API/UI contracts, and practical recommendations to make the Gurame Fish platform succeed both for real-world operations and capstone evaluation.

---

## 1. Roadmap at a glance

| Phase   | Title                                                       | Status    | Depends on | Can run in parallel with |
| ------- | ----------------------------------------------------------- | --------- | ---------- | ------------------------ |
| Phase 0 | Monorepo, tooling, health check, and quality gates          | Completed | —          | —                        |
| Phase 1 | Admin authentication, sessions, and password recovery       | Completed | Phase 0    | —                        |
| Phase 2 | Product & store settings + mobile-first Admin shell         | Completed | Phase 1    | —                        |
| Phase 3 | Sellable inventory ledger & manual stock adjustments        | Completed | Phase 2    | —                        |
| Phase 4 | Pond harvest operational notes & manual restock shortcut    | Completed | Phase 3    | Phase 5, Phase 6         |
| Phase 5 | Sales transactions, atomic stock deduction, void & WA struk | Completed | Phase 3    | Phase 4, Phase 6         |
| Phase 6 | Public customer storefront & WhatsApp order builder         | Completed | Phase 3    | Phase 4, Phase 5         |
| Phase 7 | Business & aquaculture KPI dashboard, CSV exports & QA      | Completed | Phases 4–5 | Phase 6 (independent)    |
| Post-7  | DS schema, `DS_API_KEY`, & Indonesian API/UI alignment      | Completed | Phase 7    | —                        |

```mermaid
flowchart LR
  P0["Phase 0: Monorepo & Tooling (Done)"] --> P1["Phase 1: Admin Auth (Done)"]
  P1 --> P2["Phase 2: Product Settings & Admin Shell (Done)"]
  P2 --> P3["Phase 3: Inventory Ledger & Adjustments (Done)"]
  P3 --> P4["Phase 4: Harvest Notes (Done)"]
  P3 --> P5["Phase 5: Transactions & WA Receipt (Done)"]
  P3 --> P6["Phase 6: Customer Storefront & WA Order (Done)"]
  P4 --> P7["Phase 7: KPI Dashboard & CSV Exports"]
  P5 --> P7
  P6 --> P7
```

> **Team velocity tip:** Once **Phase 3** merges, teammates can build **Phase 4 (Harvests)**, **Phase 5 (Transactions)**, and **Phase 6 (Customer Storefront)** concurrently without blocking one another.

---

## 2. Core domain workflows & invariants

Understanding the strict boundary between **Harvest**, **Sellable Inventory**, **Transactions**, and **Customer WhatsApp Inquiries** prevents the most common bugs in fish-farm inventory systems.

```mermaid
flowchart TD
  H["Pond Harvest Note (harvests: id_panen PN001+)"] -. "Optional id_referensi & UI pre-fill only (NEVER auto-adds stock)" .-> R["Admin Manual Restock (jenis: masuk)"]
  R --> INV["Sellable Inventory (saldo_kg & saldo_ekor >= 0)"]
  M["Fish Deaths (jenis: kematian)"] --> INV
  C["Manual Correction (jenis: koreksi)"] --> INV
  CUST["Customer Website (/)"] -- "Opens WhatsApp message only (NO DB write, NO stock change)" --> WA["WhatsApp Chat Off-Site"]
  WA -- "Deal completed" --> TX["Admin Records Transaction (transactions: id_transaksi TRX0001+)"]
  TX -- "Atomic deduction (jenis: terjual)" --> INV
  VOID["Admin Voids Mistaken Transaction (status: dibatalkan)"] -- "Atomic restore (jenis: batal_transaksi)" --> INV
```

### Non-negotiable business rules

| Rule                          | Specification                                                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Harvest ≠ sellable stock**  | Harvest records (`harvests`) are pond operational notes (`id_panen`, `tanggal_panen`, `jumlah_ekor`, `berat_kg`, `kolam`, `catatan`). Saving or editing a harvest never changes stock. |
| **Explicit inventory gate**   | Fish become sellable **only** when an Admin records an inventory addition (`masuk` or positive `koreksi`). When `masuk` links `id_referensi` (`PN...`), cumulative restock ≤ harvest.  |
| **Dual-unit stock tracking**  | Sellable stock tracks **both** `saldo_kg` (`NUMERIC(10,2)`, e.g. `12.50` kg) and `saldo_ekor` (`INTEGER`), backed by an immutable `inventory_movements` log (`id_mutasi` `MS0001+`).   |
| **Strict non-negative stock** | `saldo_kg >= 0` and `saldo_ekor >= 0` are enforced in both service logic (`SELECT ... FOR UPDATE`) and PostgreSQL `CHECK` constraints.                                                 |
| **Insufficient stock guard**  | If a sale or mortality entry exceeds available `kg` or `ekor`, the API rejects with `409 INSUFFICIENT_INVENTORY` and prompts the Admin to restock or apply a correction.               |
| **Whole-Rupiah pricing**      | All monetary values (`harga_per_kg_rp`, `total_rp`) use whole Indonesian Rupiah integers (`BIGINT` in SQL, safe integer in JS) with zero floating-point rounding drift.                |
| **Server-calculated inflow**  | `harga_per_kg_rp` defaults to the product's current price (editable per deal). Server computes `total_rp = (BigInt(weightHundredths) * BigInt(harga_per_kg_rp) + 50n) / 100n`.         |
| **Void instead of delete**    | Mistaken transactions are never silently deleted; voiding marks `status = 'dibatalkan'`, excludes them from revenue KPIs, and inserts a `batal_transaksi` inventory movement.          |
| **Read-only storefront**      | Opening WhatsApp from `/` never creates a transaction or reserves/decreases inventory.                                                                                                 |

---

## 3. Database schema blueprint

All schema changes use versioned TypeScript migrations under `apps/api/src/db/migrations` via `npm run db:migrate:create -- <name>`.

### Current tables (after `1795132800008_ds_column_alignment.ts`)

1. **`products`** _(MVP seeds one primary Gurame product from `data/sintetis/produk_toko.csv`; foreign keys allow adding size grades/variants later without schema changes)_
   - `id` (`uuid PRIMARY KEY`)
   - `slug` (`text NOT NULL UNIQUE`, default `'gurame-segar'`)
   - `nama_produk` (`text NOT NULL`, 1–120 chars)
   - `deskripsi` (`text NOT NULL`, 0–2000 chars)
   - `harga_per_kg_rp` (`bigint NOT NULL CHECK (harga_per_kg_rp > 0)`)
   - `rata_ikan_per_kg` (`numeric(5,2) NOT NULL CHECK (rata_ikan_per_kg > 0)`)
   - `minimal_pemesanan_kg` (`numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (minimal_pemesanan_kg > 0)`)
   - `batas_stok_menipis_kg` (`numeric(10,2) NOT NULL DEFAULT 10.00 CHECK (batas_stok_menipis_kg >= 0)`)
   - `saldo_kg` (`numeric(10,2) NOT NULL DEFAULT 0 CHECK (saldo_kg >= 0)`)
   - `saldo_ekor` (`integer NOT NULL DEFAULT 0 CHECK (saldo_ekor >= 0)`)
   - `url_foto` (`text`, nullable — falls back to bundled Gurame photo when null)
   - `nomor_whatsapp` (`text NOT NULL`, normalized digits e.g. `'6281234567890'`)
   - `alamat` (`text NOT NULL DEFAULT ''`)
   - `jam_operasional` (`text NOT NULL DEFAULT ''`)
   - `aktif` (`boolean NOT NULL DEFAULT true`)
   - `tanggal_update` (`date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date)`)
   - `sumber_data` (`text NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`)
   - `ref_sumber` (`text NOT NULL DEFAULT ''`)
   - `created_at`, `updated_at` (`timestamptz NOT NULL DEFAULT now()`)

2. **`inventory_movements`** _(Append-only audit ledger)_
   - `id` (`uuid PRIMARY KEY`)
   - `id_mutasi` (`text NOT NULL UNIQUE`, default `MS0001+` via `inventory_movement_code_seq`)
   - `product_id` (`uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT`)
   - `transaction_id` (`uuid REFERENCES transactions(id) ON DELETE RESTRICT`, nullable; required with non-blank `id_referensi` when `jenis IN ('terjual', 'batal_transaksi')`)
   - `id_referensi` (`text`, nullable `<= 64` chars — `TRX...` for sales/voids or optional `PN...` harvest code for `masuk`)
   - `jenis` (`text NOT NULL CHECK (jenis IN ('masuk', 'kematian', 'koreksi', 'terjual', 'batal_transaksi'))`)
   - `perubahan_kg` (`numeric(10,2) NOT NULL`) — positive for `masuk`/`batal_transaksi`, negative for `kematian`/`terjual`, non-zero signed for `koreksi`
   - `perubahan_ekor` (`integer NOT NULL`) — signed integer matching direction rules
   - `saldo_kg` (`numeric(10,2) NOT NULL CHECK (saldo_kg >= 0)`) — snapshot after movement
   - `saldo_ekor` (`integer NOT NULL CHECK (saldo_ekor >= 0)`) — snapshot after movement
   - `keterangan` (`text NOT NULL DEFAULT ''`)
   - `created_by` (`uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`)
   - `admin` (`text NOT NULL DEFAULT ''`) — operator name snapshot
   - `sumber_data` (`text NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`)
   - `waktu` (`timestamptz NOT NULL DEFAULT now()`)
   - Indexes: `inventory_movements_product_waktu_idx` `(product_id, waktu DESC, id DESC)`, `inventory_movements_jenis_waktu_idx` `(product_id, jenis, waktu DESC, id DESC)`

3. **`harvests`** _(Standalone pond harvest logs)_
   - `id` (`uuid PRIMARY KEY`)
   - `id_panen` (`text NOT NULL UNIQUE`, default `PN001+` via `harvest_code_seq`)
   - `tanggal_panen` (`date NOT NULL`)
   - `jumlah_ekor` (`integer NOT NULL CHECK (jumlah_ekor > 0)`)
   - `berat_kg` (`numeric(10,2) NOT NULL CHECK (berat_kg > 0)`)
   - `kolam` (`text NOT NULL DEFAULT ''`, up to 120 chars, e.g. `'Kolam Budidaya 1'`)
   - `catatan` (`text NOT NULL DEFAULT ''`, up to 1000 chars)
   - `sumber_data` (`text NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`)
   - `created_by` (`uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`)
   - `updated_by` (`uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`)
   - `created_at`, `updated_at` (`timestamptz NOT NULL DEFAULT now()`)
   - Indexes: `harvests_tanggal_panen_created_idx` `(tanggal_panen DESC, created_at DESC, id DESC)` and conditional `harvests_kolam_trgm_idx` `GIN (kolam gin_trgm_ops)` when `pg_trgm` is available

4. **`transactions`** _(Completed off-site sales & void status)_
   - `id` (`uuid PRIMARY KEY`)
   - `id_transaksi` (`text NOT NULL UNIQUE`, default `TRX0001+` via `transaction_code_seq`)
   - `product_id` (`uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT`)
   - `tanggal_transaksi` (`date NOT NULL`)
   - `jumlah_ekor` (`integer NOT NULL CHECK (jumlah_ekor > 0)`)
   - `berat_kg` (`numeric(10,2) NOT NULL CHECK (berat_kg > 0)`)
   - `harga_per_kg_rp` (`bigint NOT NULL CHECK (harga_per_kg_rp > 0)`)
   - `total_rp` (`bigint NOT NULL CHECK (total_rp >= 0)`)
   - `metode_pengambilan` (`text NOT NULL CHECK (metode_pengambilan IN ('lokasi', 'cod', 'antar'))`)
   - `nama_pembeli` (`text NOT NULL DEFAULT ''`, up to 120 chars)
   - `catatan` (`text NOT NULL DEFAULT ''`, up to 1000 chars)
   - `status` (`text NOT NULL DEFAULT 'selesai' CHECK (status IN ('selesai', 'dibatalkan'))`)
   - `alasan_pembatalan` (`text`)
   - `waktu_dibatalkan` (`timestamptz`)
   - `voided_by` (`uuid REFERENCES users(id) ON DELETE RESTRICT`)
   - `created_by` (`uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`)
   - `sumber_data` (`text NOT NULL DEFAULT 'sistem' CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'))`)
   - `waktu_dicatat` (`timestamptz NOT NULL DEFAULT now()`)
   - Indexes: `transactions_tanggal_transaksi_waktu_idx` `(tanggal_transaksi DESC, waktu_dicatat DESC, id DESC)`, `transactions_status_tanggal_idx` `(status, tanggal_transaksi DESC, waktu_dicatat DESC, id DESC)`

> **Migration ordering note:** Create `products` in Phase 2, `inventory_movements` (initially without `transaction_id` FK, or add `transaction_id` FK in Phase 5 when `transactions` is created) in Phase 3, `harvests` in Phase 4, and `transactions` + `inventory_movements.transaction_id` FK in Phase 5 so every phase's migration runs cleanly in order.

---

## 4. Completed foundation phases

### Phase 0 — Monorepo, quality gates, and API health _(Completed)_

- npm workspaces monorepo (`@fullstack/api` + `@fullstack/web`) with strict TypeScript, ESLint, Prettier + Tailwind class sorting, and `npm run check`.
- Express 5 API with `/api/v1/health`, Joi request/env validation, structured `{ data }` / `{ error }` JSON envelopes, and Supertest coverage.
- React 19 + Vite + Tailwind v4 frontend with Axios client and live health check page.

### Phase 1 — Admin authentication & session security _(Completed)_

- PostgreSQL migrations (`users`, `auth_sessions`, `refresh_tokens`, `password_reset_tokens`) and `npm run db:seed:admin`.
- Argon2id password hashing, HS256 access JWTs, rotating HttpOnly refresh cookies, `X-CSRF-Protection: 1` enforcement, per-route rate limiting, and optional SMTP recovery.
- Frontend `/login`, `/forgot-password`, `/reset-password`, `/settings/password`, `AuthGuard`, cross-tab session coordination, and initial `/dashboard` shell.

### Phase 2 — Product & store settings + mobile-first Admin shell _(Completed)_

- PostgreSQL `products` migration (`1795132800002_products.ts`) with `CHECK` constraints and idempotent `npm run db:seed:product`.
- Reusable `requireAdminAuth` + `requireCsrf` middleware (`admin-auth.ts`), public `GET /api/v1/product`, and admin `GET`/`PUT /api/v1/admin/product` with WhatsApp normalization (`62...`) and stock-field immutability.
- Warm Stone + Deep Pond Emerald `light-dark()` theme system, responsive Pond-Side `AdminLayout` (live stock header pill, mobile bottom nav, native `<dialog>` `ActionSheet`), and `/dashboard/product` settings screen with live storefront & WhatsApp previews.
- Documented in [Product & store settings](../features/product-settings.md), [Pond-side admin shell](../features/admin-shell.md), and [Design system](../features/design-system.md).

---

## 5. Upcoming vertical development phases

Each phase below is structured vertically (**Database → Backend API → Frontend Web → Verification**) so fullstack developers can ship end-to-end increments or Backend/Frontend teammates can split cleanly along the API contract.

---

### Phase 2 — Product & store settings + mobile-first Admin shell _(Completed)_

**Goal:** Establish the primary Gurame product configuration (pricing, average fish/kg, WhatsApp destination, store details, image URL, low-stock threshold) and upgrade `/dashboard` into a mobile-first **"Pond-Side" Admin shell** ready for all operational modules.

#### Database

- [x] Create migration adding `products` table with `CHECK` constraints.
- [x] Add idempotent product seeding (`npm run db:seed:product`) creating the default `'gurame-segar'` product if no product exists.

#### Backend API

- [x] Add authentication middleware (`requireAdminAuth`) for `/api/v1/admin/*` routes (Bearer JWT + active DB session check; require `X-CSRF-Protection: 1` on mutating methods `POST`/`PUT`/`PATCH`/`DELETE`).
- [x] `GET /api/v1/product` _(Public)_ — returns `{ data: { produk } }` (`nama_produk`, `deskripsi`, `harga_per_kg_rp`, `rata_ikan_per_kg`, `minimal_pemesanan_kg`, `saldo_kg`, `url_foto`, `nomor_whatsapp`, `alamat`, `jam_operasional`, `tanggal_update`, `sumber_data`, `ref_sumber`). Excludes internal admin thresholds.
- [x] `GET /api/v1/admin/product` _(Admin / `DS_API_KEY`)_ — returns full product configuration including `saldo_kg`, `saldo_ekor`, and `batas_stok_menipis_kg`.
- [x] `PUT /api/v1/admin/product` _(Admin)_ — Joi-validated update for `nama_produk`, `deskripsi`, `harga_per_kg_rp`, `rata_ikan_per_kg`, `minimal_pemesanan_kg`, `batas_stok_menipis_kg`, `url_foto`, `nomor_whatsapp` (normalized to `62...` digits), `alamat`, and `jam_operasional`. Refreshes `tanggal_update` and `sumber_data = 'sistem'`, and never overwrites `saldo_kg` or `saldo_ekor`.

#### Frontend Web

- [x] Build `AdminLayout` wrapping protected routes (`/dashboard`, `/dashboard/inventory`, `/dashboard/harvests`, `/dashboard/transactions`, `/dashboard/product`, `/settings/password`):
  - Desktop: clean left sidebar + top header with live sellable stock pill (`X.XX kg • Y ekor`).
  - Mobile ("Pond-Side UX"): fixed bottom navigation bar + sticky **"Quick Action"** trigger with minimum `44px` tap targets for single-handed phone use near ponds.
- [x] Build `/dashboard/product` (**Pengaturan Produk & Toko**) form using shadcn/ui inputs, live Rupiah preview, WhatsApp number test-link preview, and image URL preview with built-in Gurame fallback image.

#### Verification

- [x] Supertest tests covering public `GET /api/v1/product`, unauthorized/CSRF rejection on `PUT /api/v1/admin/product`, WhatsApp phone normalization, and validation errors.
- [x] DB integration test verifying constraints and idempotent product seed.
- [x] Frontend RTL test for loading, editing, and saving product settings.

---

### Phase 3 — Sellable inventory ledger & manual stock adjustments _(Completed)_

**Goal:** Enable Admins to control sellable stock explicitly—adding sellable fish (`restock`), recording fish deaths (`mortality`), and making stock reconciliations (`correction`)—with strict non-negative enforcement and a complete audit trail.

#### Database

- [x] Create migration adding `inventory_movements` table (`masuk`, `kematian`, `koreksi`, `terjual`, `batal_transaksi`) with post-movement balance snapshots (`saldo_kg`, `saldo_ekor`).

#### Backend API

- [x] Implement transactional `InventoryService.recordMovement` using `transaction()` (`BEGIN` + `SELECT ... FROM products ... FOR UPDATE`):
  - `masuk`: requires `berat_kg > 0` (up to 2 decimal places), `jumlah_ekor > 0`, and optional `id_referensi` (`^PN[0-9]+$`, validating harvest existence, `today >= tanggal_panen`, and cumulative harvest restock bounds).
  - `kematian`: converts positive `berat_kg > 0` (up to 2 decimal places) and `jumlah_ekor > 0` into negative deltas (`-berat_kg`, `-jumlah_ekor`).
  - `koreksi`: accepts signed `perubahan_kg` (up to 2 decimal places) and/or `perubahan_ekor` (at least one non-zero) with mandatory `keterangan` (1–500 chars) explaining the reconciliation (e.g., natural fish weight gain/shrinkage in holding tank).
  - Checks resulting `saldo_kg >= 0` and `saldo_ekor >= 0`; throws `409 Conflict` (`code: 'INSUFFICIENT_INVENTORY'`) with a clear Indonesian message if stock would go below zero.
- [x] `POST /api/v1/admin/inventory/movements` _(Admin, rate-limited)_ — records `masuk`, `kematian`, or `koreksi`.
- [x] `GET /api/v1/admin/inventory/movements` _(Admin / `DS_API_KEY`, rate-limited)_ — paginated (or `semua=true`) ledger with optional filters (`jenis`, `tanggal_mulai`, `tanggal_akhir` in `Asia/Jakarta`, `sumber_data`).

#### Frontend Web

- [x] Build `/dashboard/inventory` (**Stok Siap Jual**):
  - Current stock hero cards: **Berat Siap Jual (`kg`)**, **Jumlah Ikan Hidup (`ekor`)**, and **Rata-rata Aktual (`kg/ekor`)**.
  - Low-stock warning `Alert` whenever `availableWeightKg <= lowStockThresholdKg`.
  - Three dedicated, mistake-proof Pond-Side quick-action dialogs:
    1. **Tambah Stok Jual (`Restock`)** — positive kg + fish count + optional note.
    2. **Catat Ikan Mati (`Mortality`)** — dead fish count + weight (with helper button to estimate weight from `avgFishPerKg` if dead fish weren't weighed) + optional cause note.
    3. **Koreksi Stok (`Correction`)** — toggle between target actual stock (UI computes delta) or signed adjustment + mandatory note.
  - Filterable movement history table/cards with color-coded legend badges (`Masuk`, `Kematian`, `Koreksi`, `Terjual`, `Batal Transaksi`). (`Unduh CSV` buttons from `04 Stok` are deferred to Phase 7.)

#### Verification

- [x] DB concurrency test (`test:db`): two simultaneous mortality deductions against limited stock ensure one succeeds, one returns `409 INSUFFICIENT_INVENTORY`, and stock never drops below `0`.
- [x] Frontend tests verifying stock cards, low-stock alert state, and movement form validation.

---

### Phase 4 — Pond harvest operational notes & manual restock shortcut _(Completed)_

**Goal:** Give Admins a fast, reliable pond-harvest log (`harvests`) capturing date, fish count, weight, pond location, and notes—completely decoupled from automatic inventory changes—plus a convenient shortcut to open the manual Restock form.

#### Database

- [x] Create migration adding `harvests` table (`id_panen`, `tanggal_panen`, `jumlah_ekor`, `berat_kg`, `kolam`, `catatan`, `sumber_data`, `created_by`, `updated_by`), `(tanggal_panen DESC, created_at DESC, id DESC)` index, and conditional `pg_trgm` `GIN` index on `kolam`.

#### Backend API

- [x] `POST /api/v1/admin/harvests` _(Admin via `createAdminRouter`)_ — creates a harvest note with `created_by` and `updated_by`. **Must not** modify `products` or `inventory_movements`.
- [x] `GET /api/v1/admin/harvests` _(Admin / `DS_API_KEY` via `createAdminRouter`)_ — single-CTE paginated (or `semua=true`) list ordered by `tanggal_panen DESC, created_at DESC, id DESC` with clamped `halaman`, `tanggal_mulai` / `tanggal_akhir`, `kolam`, and `sumber_data` filters, plus period totals (`total_berat_kg`, `total_ekor`).
- [x] `PUT /api/v1/admin/harvests/:id` & `DELETE /api/v1/admin/harvests/:id` _(Admin via `createAdminRouter`)_ — updates (`updated_by`) or deletes harvest notes without any side effect on inventory (`404 HARVEST_NOT_FOUND` if missing).

#### Frontend Web

- [x] Build `/dashboard/harvests` (**Catatan Panen Kolam**):
  - Clear informational banner: _"Catatan panen tidak otomatis menambah stok jual. Gunakan tombol Tambah ke Stok Jual setelah ikan disortir."_
  - Quick-entry form: `Tanggal Panen` (defaults to `Asia/Jakarta` today and syncs across midnight), `Jumlah Ikan (ekor)`, `Total Berat (kg)` (displays calculated `rata-rata ekor/kg` live), optional `Lokasi Kolam` (e.g., `Kolam B2`), and `Catatan Panen / Sortir (opsional)`.
  - Harvest history list (`Riwayat Panen`) with `DateRangePopover` period filter (`Bulan Ini` default), debounced `Lokasi / Kolam` `<search>`, edit/delete `ActionSheet` dialogs, and **"Buka Form Stok Jual"** on each row navigating to Phase 3's manual Restock dialog with a pre-filled note (`"Hasil sortir panen <kolam> — <tanggal>"`) and harvest reference banner—returning to `/dashboard/harvests` when cancelled or closed.

#### Verification

- [x] API & DB tests proving creating, updating, and deleting harvests leaves `products.available_weight_kg` and `inventory_movements` completely unchanged, and verifying `updated_by`, validation bounds, and `page > totalPages` clamping.
- [x] Frontend tests verifying harvest creation, validation, error recovery, pagination, `?action=create`, and the manual Restock shortcut / return-to-harvests flow.

---

### Phase 5 — Sales transactions, atomic stock deduction, void recovery & 1-click WA receipt _(Completed)_

**Goal:** Let Admins record completed sales, enforce `cash_inflow = weight_kg × price_per_kg`, atomically deduct sellable stock, safely recover from entry mistakes via **Void**, and copy a formatted WhatsApp receipt in one tap.

#### Database

- [x] Create migration adding `transactions` table and linking `inventory_movements.transaction_id` (`REFERENCES transactions(id) ON DELETE RESTRICT NOT VALID`), `inventory_movements_transaction_reason_chk`, partial unique index `inventory_movements_transaction_reason_uidx`, and a `down()` guard preventing rollback when `transactions` has rows.

#### Backend API

- [x] `POST /api/v1/admin/transactions` _(Admin via `createAdminRouter`)_ — runs inside a single PostgreSQL transaction:
  1. Computes `BigInt`-safe `total_rp = (BigInt(weightHundredths) * BigInt(harga_per_kg_rp) + 50n) / 100n`.
  2. Locks primary `products` row (`FOR UPDATE`).
  3. Checks `saldo_kg >= berat_kg` and `saldo_ekor >= jumlah_ekor`; otherwise throws `409 INSUFFICIENT_INVENTORY` (returning current `saldo_kg` and `saldo_ekor` in `error.meta` and field-level `details` so the UI can offer a quick restock/correction modal).
  4. Inserts `transactions` row (`status = 'selesai'`, `sumber_data = 'sistem'`).
  5. Updates `products` stock and inserts `inventory_movements` row (`jenis = 'terjual'`, `transaction_id`, `id_referensi = id_transaksi`, negative deltas).
- [x] `GET /api/v1/admin/transactions` _(Admin / `DS_API_KEY` via `createAdminRouter`)_ — single-CTE paginated (or `semua=true`) list with filters (`tanggal_mulai`, `tanggal_akhir`, `metode_pengambilan`, `status`, `sumber_data`), clamped `halaman`, and summary totals (`ringkasan`) computed solely from matching `selesai` transactions.
- [x] `POST /api/v1/admin/transactions/:id/void` _(Admin via `createAdminRouter`)_ — requires non-blank `{ alasan_pembatalan }`:
  1. Locks transaction (`404 TRANSACTION_NOT_FOUND` if missing, `409 ALREADY_VOIDED` if already `dibatalkan`) and product rows (`FOR UPDATE`).
  2. Marks transaction `status = 'dibatalkan'`, trimmed `alasan_pembatalan`, `waktu_dibatalkan = now()`, `voided_by`.
  3. Restores `berat_kg` and `jumlah_ekor` to `products` and inserts `inventory_movements` (`jenis = 'batal_transaksi'`, `transaction_id`, `id_referensi = id_transaksi`).

#### Frontend Web

- [x] Build `/dashboard/transactions` (**Transaksi Penjualan**):
  - Fast Pond-Side **Catat Transaksi** form (`TransactionForm`):
    - `Tanggal Transaksi` (defaults to `Asia/Jakarta` today, syncs across midnight, focuses on `?action=create`)
    - `Berat Terjual (kg)` & `Jumlah Ikan (ekor)` with inline remaining stock badges (`saldo_kg`, `saldo_ekor`)
    - `Harga per Kg (Rp)` (pre-filled from `product.harga_per_kg_rp`, editable with `"Reset ke harga produk"`)
    - Read-only live **Total Kas Masuk (`Rp`)** (`calculateCashInflowIdr`)
    - Native `<fieldset>`/`<legend>` `Metode Pengambilan` radio pills: `Ambil di Lokasi`, `COD`, `Diantar`
    - Optional `Nama Pembeli` & `Catatan`
  - **Insufficient Stock helper**: if Admin enters more kg/fish than available or receives `409 INSUFFICIENT_INVENTORY`, `aria-describedby` links inputs to an inline warning `Alert` with one-tap **Tambah Stok** and **Koreksi Stok** buttons opening `InventoryDialog` without losing form state.
  - **Summary, filters & post-save receipt**: `Total Kas Masuk Selesai` summary card above filters, default `7 Hari Terakhir` `DateRangePopover`, `WhatsappReceiptDialog` opening automatically after save (and per-row `"Salin Struk WA"` hidden on `voided` rows; `"Unduh CSV"` deferred to Phase 7).
  - **Batalkan (`VoidTransactionDialog`)**: requires `voidReason`, shows stock restoration notice, refreshes list/product on `409 ALREADY_VOIDED`, and restores focus to `#transactions-list-heading`.

#### Verification

- [x] DB transactional tests (`test:db`):
  - Recording a sale decreases stock and logs a `sale` movement atomically (`BigInt` precision covered).
  - Insufficient weight or fish count rolls back completely with zero partial writes.
  - Pre-existing orphaned `inventory_movements` rows (`NOT VALID` FK) do not block `up`/`down`/`up` when `transactions` is empty, while existing `transactions` rows block rollback.
  - Voiding restores exact weight and fish count, logs `void_reversal`, prevents double-voiding, and returns `404 TRANSACTION_NOT_FOUND` on unknown IDs.
- [x] API HTTP tests and Frontend RTL tests covering auto-calculated `cashInflow`, insufficient stock alerts/stock dialog recovery, void confirmation + focus restoration, and clipboard/backdated receipt formatting.

---

### Phase 6 — High-conversion public customer storefront & WhatsApp order flow _(Completed)_

**Goal:** Turn `/` into an inviting, fast, trustworthy Gurame storefront where customers check live availability, calculate estimated price & fish count, and launch a pre-formatted WhatsApp chat in seconds.

#### Routing & API

- [x] Move existing technical `StatusPage` from `/` to `/status` (updating `status-page` route references while keeping all `StatusPage` tests green).
- [x] Consume public `GET /api/v1/product` from Phase 2 (no new backend endpoints needed; storefront makes zero mutating calls).

#### Frontend Web

- [x] Build public `StorefrontPage` at `/`:
  - **Freshness & Trust Hero**: Product name, appetizing Gurame photo (`imageUrl` with high-quality local fallback), description, **Harga per Kg (`Rp .../kg`)**, average size badge (`~X ekor/kg`), and live stock indicator (`Stok tersedia: XX.X kg` or `Stok sedang kosong`).
  - **Interactive Order Calculator Card**:
    - Desired weight input (`kg`, respecting `minOrderKg`, with quick-pick chips e.g. `1 kg`, `2 kg`, `5 kg`, `10 kg`).
    - Instant breakdown: **Estimasi Total Harga (`Rp ...`)** and **Estimasi Jumlah Ikan (`~X–Y ekor`)** with a clear note that final total follows actual scale weight when packed.
    - Optional `Nama Anda` and `Metode Pengambilan` selector (`Ambil di Lokasi`, `COD (Bayar saat Terima)`, `Diantar / Kurir`) with clear microcopy explaining each method.
    - Primary CTA **"Pesan Sekarang via WhatsApp"** opening `https://wa.me/<whatsappNumber>?text=<encodedMessage>` in a new tab.
  - **Out-of-stock / Over-stock UX**:
    - If `desiredKg > availableWeightKg` (when stock > 0), show a friendly notice that current ready stock is `X kg` (allowing customer to either cap to `X kg` or ask via WhatsApp for larger orders).
    - When `availableWeightKg === 0`, switch CTA to **"Tanya Ketersediaan Stok via WhatsApp"** with a pre-filled inquiry message.
  - **Store Info Footer**: Store address, operating hours, subtle `"Masuk Admin"` link (`/login`).

#### Verification

- [x] Frontend RTL tests verifying:
  - Live Rupiah & estimated fish calculation as customer types `kg`.
  - Generated `wa.me` URL and URL-encoded Bahasa Indonesia message across pickup options.
  - Zero-stock fallback UI and API error/retry state.

#### Implementation notes

- Implemented in `apps/web/src/pages/storefront-page.tsx` with `usePublicProduct` (`apps/web/src/hooks/use-public-product.ts`), `fetchPublicProduct` (`apps/web/src/api/product.ts`), and pure order helpers in `apps/web/src/lib/storefront.ts` + `apps/web/src/lib/format.ts`. Full contract in [Customer storefront](../features/storefront.md).
- The storefront silently re-fetches `GET /api/v1/product` when the tab becomes visible again (`visibilitychange`), so stock released from `/dashboard/inventory` shows up when the customer returns from WhatsApp or another tab (demo step 3).
- RTL coverage lives in `apps/web/tests/storefront-page.test.tsx` (plus a `/status` route test in `apps/web/tests/status-page.test.tsx`). Verified with `npm run format` and `npm run check` before merging (PR #2).

---

### Phase 7 — Aquaculture & business KPI dashboard, CSV exports & launch polish _(Completed)_

**Goal:** Transform `/dashboard` from a blank landing shell into an executive decision center for the farm owner, add one-click CSV bookkeeping exports for Excel/Google Sheets, and run full launch verification.

#### Backend API

- [x] `GET /api/v1/admin/dashboard/summary?tanggal_mulai=YYYY-MM-DD&tanggal_akhir=YYYY-MM-DD&sumber_data=...` _(Admin / `DS_API_KEY`)_ — validates `>= 1970-01-01`, `<= today` (`Asia/Jakarta`), `tanggal_mulai <= tanggal_akhir`, and max span `1827` days (5 years); returns aggregated metrics in 3 single-scan queries:
  - **Current Stock Snapshot (`ringkasan_stok`)**: `saldo_kg`, `saldo_ekor`, `batas_stok_menipis_kg`, `stok_menipis`, `harga_per_kg_rp`.
  - **Sales KPIs (`penjualan`, `status = 'selesai'`)**: `total_rp`, `total_berat_kg`, `total_ekor`, `jumlah_selesai`, `rata_harga_per_kg_rp`, `rincian_metode_pengambilan`, and auto-bucketed (`hari`/`minggu`/`bulan`) `seri_kas_masuk`.
  - **Aquaculture Mortality Insight (`kematian`, `jenis = 'kematian'`)**: `jumlah_kejadian`, `jumlah_ekor`, `berat_kg`, and `estimasi_kerugian_rp` (`berat_kg × harga_per_kg_rp`).
  - **Pond Harvest vs. Restock Summary (`panen_vs_stok_masuk`)**: `panen_berat_kg`, `panen_ekor` vs. `masuk_berat_kg`, `masuk_ekor`.
- [x] CSV Export endpoints (streamed `text/csv; charset=utf-8` via PostgreSQL `NO SCROLL CURSOR` batches with `SET LOCAL statement_timeout`, UTF-8 BOM `\uFEFF`, `X-Content-Type-Options: nosniff`, and DS-aligned columns):
  - `GET /api/v1/admin/exports/transactions.csv?tanggal_mulai=...&tanggal_akhir=...&metode_pengambilan=...&status=...&sumber_data=...`
  - `GET /api/v1/admin/exports/harvests.csv?tanggal_mulai=...&tanggal_akhir=...&kolam=...&sumber_data=...`
  - `GET /api/v1/admin/exports/inventory-movements.csv?jenis=...&tanggal_mulai=...&tanggal_akhir=...&sumber_data=...`

#### Frontend Web

- [x] Upgrade `/dashboard` (**Ringkasan usaha**):
  - Date range selector (`Hari Ini`, `7 Hari`, `30 Hari`, `Bulan Ini`, `Kustom`).
  - **Pond-Side Quick Action Bar**: `+ Catat Transaksi`, `+ Tambah Stok Jual`, `Catat Panen`, `Catat Ikan Mati`.
  - KPI Cards: **Total Kas Masuk (`Rp`)**, **Ikan Terjual (`kg` & `ekor`)**, **Stok Siap Jual Saat Ini**, **Kematian Ikan (Kerugian)**, and **Panen vs Stok Masuk (`kg`)**.
  - Accessible interactive `<button>` bar trend of cash inflow (with `aria-live="polite"` readout + `sr-only` data table) & pickup method distribution.
  - **Unduh CSV** popover on the desktop `/dashboard` header (`CsvExportMenu` using shared `usePopover` with focus restoration) and inside the mobile `Aksi Cepat` sheet (`AdminLayout`), plus contextual CSV buttons on `/dashboard/transactions`, `/dashboard/inventory`, and `/dashboard/harvests`.

#### Verification

- [x] API & DB tests verifying KPI math accuracy (confirming `voided` transactions are excluded from revenue, mortality loss matches movement logs, and future/oversized ranges are rejected cleanly).
- [x] CSV export tests verifying cursor streaming across batches, headers (`X-Content-Type-Options: nosniff`), UTF-8 BOM, CSV formula-injection escaping (prefixing leading `=`, `+`, `-`, `@`, `\t`, `\r`, including after `\n`, in free-text cells with `'`), and filter parity.
- [x] Full suite pass: `npm run check` and `npm run test:db`.

---

### Post-Phase 7 — DS Schema, Read-Only API Key & Contract Alignment _(Completed)_

**Goal:** Align the PostgreSQL schema, API contracts, CSV exports, product seeder, and frontend forms/tables to the Data Science team's specification ([Data DS untuk Tim Full Stack](../requirements/Data%20DS%20untuk%20Tim%20Full%20Stack.md)), and add read-only `DS_API_KEY` machine access for DS/AI pipelines. Full cross-cutting reference in [DS integration & schema alignment](../features/ds-integration.md).

- [x] **Database migrations (`0006`–`0009`):** Added business codes (`id_panen` `PN001+`, `id_transaksi` `TRX0001+`, `id_mutasi` `MS0001+`, `id_referensi`), Indonesian enums (`lokasi|cod|antar`, `selesai|dibatalkan`, `masuk|kematian|koreksi|terjual|batal_transaksi`), Indonesian column names, `sumber_data`/`ref_sumber`/`tanggal_update`/`admin`, validated `inventory_movements_transaction_id_fkey`, and dropped temporary analysis tables (`0009`).
- [x] **CSV-driven product seeder:** Updated `npm run db:seed:product` (`seed-product.ts` + `csv.ts`) to parse and validate `data/sintetis/produk_toko.csv` (and bundle it in `deploy/api/Dockerfile`).
- [x] **Read-only `DS_API_KEY` & CORS/CSRF hardening:** Added optional `DS_API_KEY` (`X-API-Key` or Bearer token, `GET`-only `ds_reader`, `403 READ_ONLY_API_KEY` on mutating verbs), reordered `createAdminRouter` (`limiter` → `requireAdminAuth` → `requireCsrf`), and enforced non-empty `Origin` in `production`.
- [x] **API contracts & export streaming hardening:** Updated all JSON/query keys to Indonesian DS names, added `sumber_data` filters and `semua=true` (`MAX_UNPAGINATED_ROWS = 2000`, `400 TOO_MANY_ROWS`), enforced `id_referensi` harvest-restock bounds (`409 HARVEST_RESTOCK_EXCEEDED`), aligned CSV export headers, added `SET LOCAL statement_timeout` to `streamPgCursor`, and pulled the first cursor chunk before flushing HTTP `200` headers.
- [x] **Frontend DS alignment & UX hardening:** Updated all `@fullstack/web` API clients, forms, tables, and WhatsApp receipts (`No. Transaksi: TRX0001`, `Ambil di Lokasi`), deduplicated clamped-pagination fetches (`skipFetchKeyRef`), hardened `ActionSheet` close/dismissal, and prevented iOS coarse-pointer input zoom (`[@media(pointer:coarse)]:text-base`).

---

## 6. Standard Bahasa Indonesia message templates

### Customer WhatsApp order message (`saldo_kg > 0`)

```text
Halo Admin, saya ingin memesan *Ikan Gurame Segar*.

• Berat pesanan: 3.00 kg (estimasi ~7–9 ekor)
• Estimasi harga: Rp 135.000 (Rp 45.000/kg)
• Metode pengambilan: COD (Bayar di Tempat)
• Nama pemesan: Budi

Mohon info ketersediaan dan total akhirnya setelah ditimbang ya. Terima kasih!
```

> **Note:** The `Nama pemesan:` line is omitted when the customer leaves `Nama Anda` empty. When `desiredKg > availableWeightKg` (and stock is above `0`), the storefront inserts one extra paragraph before the closing line: `Pesanan saya melebihi stok siap jual di website (4.50 kg). Apakah bisa dipenuhi?`

### Customer WhatsApp stock inquiry (`saldo_kg === 0`)

```text
Halo Admin, saya melihat stok *Ikan Gurame Segar* di website sedang habis. Kapan stok siap jual tersedia kembali untuk pesanan sekitar 3.00 kg? Terima kasih!
```

> **Note:** If the weight input is empty or invalid, the inquiry drops `untuk pesanan sekitar … kg` and asks only `Kapan stok siap jual tersedia kembali?`.

### Admin 1-click WhatsApp receipt (`Salin Teks Struk` / `Salin Struk WA`)

```text
*STRUK PEMBELIAN — USAHA GURAME*

No. Transaksi: TRX0001
24 Nov 2026 • 14.30 WIB
Pembeli: Budi Santoso
Jumlah: 7 ekor
Berat: 3,10 kg
Harga: Rp 45.000/kg
Pengambilan: COD

*Total Bayar: Rp 139.500*

Terima kasih atas pembelian Anda.
```

> **Note:** When `tanggal_transaksi` is backdated and differs from `waktu_dicatat`'s `Asia/Jakarta` calendar date, the clock suffix (`• HH.MM WIB`) is omitted, leaving only the calendar date; if `nama_pembeli` is empty, the `Pembeli:` line is omitted.

---

## 7. Ideas & playbook to make this project succeed

### A. Domain ideas that impress real owners & capstone evaluators

1. **Mortality Opportunity-Loss Visibility (`Kerugian Kematian Ikan`)**
   - Most student projects only show "current stock" and "total sales". Showing fish-farm owners _"12 fish (4.2 kg) died this month ≈ Rp 189.000 potential revenue lost"_ turns raw logs into actionable pond/water-quality feedback.
2. **Pond-Side Mobile Ergonomics**
   - Fish harvests, mortality checks, and cash handovers happen outdoors with wet hands—not at a desk. Designing Admin actions with sticky mobile buttons, numeric input keyboards (`inputMode="decimal"` / `inputMode="numeric"`), smart defaults (today's date, current product price), and 2-tap workflows makes the app genuinely usable in the field.
3. **Closing the WhatsApp Loop (`WA Order → Physical Weigh-In → 1-Click WA Struk`)**
   - Because live fish cannot have an exact weight until netted and placed on a scale, online cart checkouts fail for live fish businesses. Explaining _why_ the customer estimates weight online, chats on WhatsApp, and receives an exact weighed receipt back on WhatsApp demonstrates deep product thinking during capstone Q&A.
4. **Accountant-Ready CSV Exports (with Spreadsheet Injection Protection)**
   - UMKM owners still share monthly summaries in Excel or Google Sheets. Providing UTF-8 BOM CSV exports—while sanitizing free-text notes against CSV formula injection—shows both business empathy and security maturity.

### B. Engineering practices to keep velocity high and bugs zero

1. **Money & Weight Precision Discipline**
   - PostgreSQL returns `NUMERIC` and `BIGINT` columns as strings in `node-pg` (`pg`) by default to preserve precision. Parse and format them through a dedicated shared helper (`parseNumericKg`, `formatRupiah`) in `apps/api` and `apps/web` rather than ad-hoc `Number()` calls scattered across components.
2. **Concurrency Safety on Inventory**
   - Always lock the `products` row (`SELECT ... FOR UPDATE`) inside a single `BEGIN ... COMMIT` database client transaction before validating and updating `available_weight_kg` and `available_fish_count`. Include one parallel-request test in `apps/api/tests/db/` to prove stock can never go negative under race conditions.
3. **Parallel Team Workflow (Backend + Frontend)**
   - At the start of each phase, spend 15 minutes locking the **endpoint URL, request payload, and JSON response type**. Once agreed:
     - **Backend** implements migration + repository + service + controller + Supertest/DB tests.
     - **Frontend** builds API client functions + hooks + pages + RTL tests (mocking the API function in Vitest just like `apps/web/tests/status-page.test.tsx`).
     - Both merge cleanly with zero rework.

### C. Recommended 5-minute capstone demo script

1. **Show the Empty-Stock Guardrail (30s):** Open `/` as a Customer when stock is `0 kg` → show the `"Tanya Ketersediaan Stok via WhatsApp"` state.
2. **Log a Pond Harvest Note (45s):** Switch to Admin mobile view (`/dashboard/harvests`) → record harvesting `100 ekor / 36.50 kg` from `Kolam A1`. Point out on the top badge that **sellable stock is still `0 kg`** (proving Harvest ≠ Sellable Inventory).
3. **Release Sorted Fish into Sellable Inventory (45s):** Click `"Buka Form Stok Jual"` → enter the sorted sellable subset (`80 ekor / 30.00 kg`). Show `/` immediately updating live to `30.00 kg` available!
4. **Customer Storefront Order (45s):** As a Customer on `/`, enter `3 kg`, choose `COD`, see instant `Rp` + `~ekor` estimate, and click **Pesan via WhatsApp** to preview the formatted message.
5. **Record Weighed Sale + Copy WA Struk (60s):** Back as Admin, record the actual weighed sale (`7 ekor`, `3.10 kg`) → show stock automatically dropping to `26.90 kg / 73 ekor` → click **Salin Struk WhatsApp** and paste the formatted receipt.
6. **Log Mortality, Void a Typo & Export KPIs (45s):** Log `2 ekor` fish death, demonstrate voiding a mistaken transaction (stock restores cleanly), show `/dashboard` KPI & mortality cards, and download `transactions.csv`.

---

## Related documentation

- [Product knowledge](product-knowledge.md) — Confirmed business rules and domain definitions
- [Developer onboarding](../onboarding.md) — Local setup, layer conventions, and verification workflow
- [Admin authentication](../features/authentication.md) — Auth configuration, security contract, and DB test setup
- [Product & store settings](../features/product-settings.md) — Phase 2 product schema, API contract, and settings UI
- [Sellable inventory ledger](../features/inventory.md) — Phase 3 ledger schema, concurrency locking, and stock adjustment UI
- [Pond harvest operational notes](../features/harvests.md) — Phase 4 standalone harvest logs and restock shortcut
- [Sales transactions](../features/transactions.md) — Phase 5 atomic sales, void reversal, and WhatsApp receipt UI
- [Customer storefront](../features/storefront.md) — Phase 6 public storefront, order calculator, and WhatsApp order/inquiry flow
- [KPI dashboard & CSV exports](../features/dashboard.md) — Phase 7 executive KPI summary, streamed CSV exports, and module relations
- [Developer portal & live API playground](../features/developer-portal.md) — OpenAPI 3.1.0 docs and interactive Live API Runner
- [DS integration & schema alignment](../features/ds-integration.md) — DS schema alignment, `DS_API_KEY`, pagination, and CSV parity
- [Front-End UI tech debt](../tech-debt.md) — UI surfaces not yet covered by Wonder Design
- [Documentation hub](../README.md) — Entry point for all project docs
