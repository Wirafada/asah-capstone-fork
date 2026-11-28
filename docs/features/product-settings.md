# Product & Store Settings (Phase 2)

Product & Store Settings establishes the primary Gurame catalog record (`products`), exposes a read-only public endpoint for the customer storefront, and provides admins with an authenticated management form (`/dashboard/product`) featuring live storefront and WhatsApp order previews.

## Key files

| Workspace        | Files                                                                                                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fullstack/api` | `src/db/migrations/1795132800002_products.ts`, `src/middleware/admin-router.ts`, `src/repositories/product.repository.ts`, `src/services/product.service.ts`, `src/services/seed-product.ts`, `src/scripts/seed-product.ts`, `src/validation/product.ts`, `src/controllers/product.controller.ts`, `src/routes/product.ts` |
| `@fullstack/web` | `src/api/product.ts`, `src/hooks/use-admin-product.ts`, `src/pages/product-settings-page.tsx`, `src/lib/format.ts`, `src/assets/gurame-fallback.jpg`                                                                                                                                                                       |
| Tests            | `apps/api/tests/product-http.test.ts`, `apps/api/tests/db/product.test.ts`, `apps/web/tests/product-page.test.tsx`                                                                                                                                                                                                         |

---

## Database schema & product seeder

Migration `1795132800002_products.ts` creates the `products` table:

| Column                     | Type            | Constraints & purpose                                                                  |
| -------------------------- | --------------- | -------------------------------------------------------------------------------------- |
| `id`                       | `uuid`          | Primary key                                                                            |
| `slug`                     | `text`          | `NOT NULL UNIQUE DEFAULT 'gurame-segar'` (primary product lookup priority)             |
| `name`                     | `text`          | `1`–`120` trimmed characters                                                           |
| `description`              | `text`          | `DEFAULT ''`, up to `2000` characters                                                  |
| `price_per_kg_idr`         | `bigint`        | `> 0`; whole Indonesian Rupiah (`IDR`) per kilogram                                    |
| `avg_fish_per_kg`          | `numeric(5,2)`  | `> 0`; used to estimate fish count (`~min–max ekor`) from customer `kg` input          |
| `min_order_kg`             | `numeric(6,2)`  | `DEFAULT 1.00`, `> 0`                                                                  |
| `low_stock_threshold_kg`   | `numeric(10,2)` | `DEFAULT 10.00`, `>= 0` (internal admin warning threshold)                             |
| `available_weight_kg`      | `numeric(10,2)` | `DEFAULT 0`, `>= 0` (read-only in Phase 2; mutated only via Phase 3/5 stock movements) |
| `available_fish_count`     | `integer`       | `DEFAULT 0`, `>= 0` (read-only in Phase 2; mutated only via Phase 3/5 stock movements) |
| `image_url`                | `text`          | Nullable `http(s)` URL; falls back to bundled Gurame photo when `null`                 |
| `whatsapp_number`          | `text`          | `CHECK (whatsapp_number ~ '^62[0-9]{7,13}$')` normalized Indonesian digits             |
| `store_address`            | `text`          | `DEFAULT ''`, up to `500` characters                                                   |
| `operating_hours`          | `text`          | `DEFAULT ''`, up to `200` characters                                                   |
| `is_active`                | `boolean`       | `DEFAULT true`                                                                         |
| `created_at`, `updated_at` | `timestamptz`   | `DEFAULT now()` (`updated_at` refreshed on `PUT /api/v1/admin/product`)                |

### Locking helpers (`product.repository.ts`)

`ProductRepository` provides `findPrimaryAdminForUpdate()` (used by Phase 3 stock adjustments and Phase 5 sale creation) and `findByIdForUpdate(id)` (used by Phase 5 transaction void reversal) to lock the target `products` row inside PostgreSQL transactions before updating `available_weight_kg` and `available_fish_count`.

### Precision helpers (`product.repository.ts`)

Because `node-pg` (`pg`) returns `BIGINT` and `NUMERIC` columns as strings, `ProductRepository` parses them deterministically through:

- `parseSafeRupiah(value)` — parses whole-Rupiah integers and throws if outside `Number.isSafeInteger`.
- `parseNumericKg(value)` — rounds `NUMERIC(_, 2)` values cleanly to 2 decimal places (`Math.round(parsed * 100) / 100`).

### Idempotent seeding

```sh
npm run db:seed:product
```

`seedProduct(pool)` checks `SELECT 1 FROM products LIMIT 1` and inserts `DEFAULT_PRODUCT_SEED` (`'gurame-segar'`, `Rp 45.000/kg`, `2.50 ekor/kg`, `0.00 kg` initial stock) only when the `products` table is empty. Re-running it never overwrites admin edits.

---

## API contract

### 1. Public product card — `GET /api/v1/product`

Unauthenticated read endpoint consumed by the customer storefront at `/` ([Phase 6](storefront.md)). Returns the primary active product (`WHERE is_active = true`), omitting internal admin-only fields (`id`, `slug`, `availableFishCount`, `lowStockThresholdKg`, `isActive`, `updatedAt`).

```json
{
  "data": {
    "product": {
      "name": "Ikan Gurame Segar",
      "description": "Gurame sehat dari kolam sendiri. Tersedia hidup atau dibersihkan sesuai permintaan.",
      "pricePerKgIdr": 45000,
      "avgFishPerKg": 2.5,
      "minOrderKg": 1,
      "availableWeightKg": 0,
      "imageUrl": null,
      "whatsappNumber": "6281234567890",
      "storeAddress": "Jl. Raya Kolam Mandiri No. 12, Bogor",
      "operatingHours": "Senin–Minggu, 07.00–17.00 WIB"
    }
  }
}
```

Returns `404 PRODUCT_NOT_FOUND` if no active product exists.

### 2. Admin product configuration — `GET /api/v1/admin/product`

Mounted via `createAdminRouter` (`src/middleware/admin-router.ts`), enforcing `Authorization: Bearer <accessToken>` (`requireAdminAuth`), `express-rate-limit` (default `120` requests/minute returning `429 RATE_LIMITED`), and `Cache-Control: no-store`. Returns the full `AdminProduct` object including `id`, `slug`, `availableFishCount`, `lowStockThresholdKg`, `isActive`, and `updatedAt`.

### 3. Update product & store settings — `PUT /api/v1/admin/product`

Mounted via the same `createAdminRouter` (`requireAdminAuth`, `requireCsrf` validating `X-CSRF-Protection: 1` and `CLIENT_ORIGIN`, rate limiting, and `Cache-Control: no-store`). Validated by `updateProductSchema` (`src/validation/product.ts`) with Bahasa Indonesia field labels:

- **`whatsappNumber` normalization:** Accepts `0812-3456-7890`, `+62 812 3456 7890`, or `6281234567890`, strips spaces/punctuation, converts leading `0` or `+62` to `62`, and validates `^62[0-9]{7,13}$`.
- **`imageUrl` normalization:** Empty/whitespace strings convert to `null`; non-empty values must be valid `http` or `https` URLs (`<= 2048` chars).
- **Stock safety:** `availableWeightKg` and `availableFishCount` are rejected as unknown keys (`unknown(false)`) and never touched by `ProductRepository.updatePrimary`.

Returns `200` with `{ data: { product, message: "Pengaturan produk dan toko berhasil disimpan." } }`.

---

## Frontend UI (`/dashboard/product`)

`ProductSettingsPage` (`apps/web/src/pages/product-settings-page.tsx`) is lazy-loaded inside `AdminLayout` and consumes `useAdminProduct()` so saving immediately updates the header's live stock/product state without an extra round-trip:

- **Two-column desktop / stacked mobile layout:**
  - **Left column (editable cards):**
    1. _Informasi Produk Gurame_ — `name`, `description`, `UnitInput` fields for `pricePerKgIdr` (`Rp`), `avgFishPerKg` (`ekor/kg`), `minOrderKg` (`kg`), `lowStockThresholdKg` (`kg`), plus `imageUrl` with a one-tap `"Gunakan foto bawaan"` reset button. Decimal inputs display Indonesian comma formatting (`formatDecimalInput`, e.g., `2,50`), normalize typed `.` to `,` on blur and submit (`normalizeDecimalDisplay`), enforce up to 2 decimal places (`hasMoreThanTwoDecimals`), and parse exact hundredths via `parseDecimalToHundredths`.
    2. _Kontak WhatsApp & Informasi Toko_ — `whatsappNumber` (`font-mono`), live `"Tes Buka Link WA"` external link button (enabled whenever the normalized number matches `^62[0-9]{7,13}$`), `storeAddress`, and `operatingHours`.
  - **Right column (live previews):**
    1. _Pratinjau Toko_ — live preview of the customer product card, formatted Rupiah price (`formatRupiah`), stock badge, and automatic fallback to `gurame-fallback.jpg` when `imageUrl` is empty or fails `onError`.
    2. _Pratinjau Pesan WhatsApp_ — live `3.00 kg` sample order message built with `buildWhatsappOrderMessage` showing estimated fish range (`formatFishRange`) and total Rupiah estimate.

---

## Verification

```sh
npm test
npm run test:db
```

- **HTTP & normalization tests:** `apps/api/tests/product-http.test.ts`
- **Migration, `CHECK` constraint & stock-immutability DB tests:** `apps/api/tests/db/product.test.ts`
- **Form, validation & live preview RTL tests:** `apps/web/tests/product-page.test.tsx`

---

- [Documentation hub](../README.md)
- [Pond-side admin shell](admin-shell.md)
- [Sellable inventory ledger](inventory.md)
- [Sales transactions](transactions.md)
- [Development phases](../product/development-phases.md)
