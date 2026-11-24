# Design System & Dark/Light Theming

The frontend implements the **Warm Stone + Deep Pond Emerald** design language defined in Wonder Design (`00 Sistem Desain Dan Alur`), powered by Tailwind CSS v4, native CSS `light-dark()` color tokens, self-hosted fonts, and accessible Pond-Side UI primitives.

## Key files

| File                                       | Responsibility                                                                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/index.html`                      | `<html lang="id">`, `<meta name="color-scheme">`, and synchronous FOUC-prevention boot script                                                                             |
| `apps/web/src/index.css`                   | Light/dark raw tokens, `light-dark()` mappings, `@supports` fallback, `@theme` bindings                                                                                   |
| `apps/web/src/lib/theme.ts`                | External theme store (`useTheme`, `toggleTheme`), `matchMedia` & cross-tab `storage` sync                                                                                 |
| `apps/web/src/components/theme-toggle.tsx` | Accessible `48px` dark-mode toggle button (`aria-label="Mode gelap"`, `aria-pressed`)                                                                                     |
| `apps/web/src/main.tsx`                    | Self-hosted `@fontsource/plus-jakarta-sans` and `@fontsource/jetbrains-mono` font imports                                                                                 |
| `apps/web/src/lib/format.ts`               | Rupiah, kg, decimal normalization (`formatDecimalInput`, `normalizeDecimalDisplay`, `parseDecimalToHundredths`), `Asia/Jakarta` date/timestamp, and WhatsApp URL builders |
| `apps/web/src/components/ui/*`             | `Button`, `Input`, `UnitInput`, `Textarea`, `Card`, `Badge`, `Alert`, `Label`, `ActionSheet`                                                                              |

---

## Color-scheme & `light-dark()` architecture

Instead of toggling `.dark` classes across React trees, the theme system relies on the browser's native `color-scheme` cascade:

1. **Zero-flash startup (`index.html`):** `<meta name="color-scheme" content="light dark" />` defaults to the OS preference. A tiny inline `<script>` in `<head>` reads `localStorage.getItem('color-scheme')` before first paint and pins `content="light"` or `content="dark"` when the user has an explicit override.
2. **CSS token resolution (`src/index.css`):**
   - `:root:has(> head > meta[name='color-scheme'][content='dark'])` sets `color-scheme: dark` (and `'light'` sets `color-scheme: light`).
   - Inside `@supports (color: light-dark(white, black))`, semantic variables (`--background`, `--foreground`, `--card`, `--primary`, `--border`, and status tokens) resolve automatically via `light-dark(var(--raw-*-light), var(--raw-*-dark))`.
   - Inside `@supports not (color: light-dark(white, black))`, explicit `@media (prefers-color-scheme: dark)` and `:root:has(...)` blocks provide identical fallback colors for older browsers.
3. **Reactive store (`src/lib/theme.ts`):**
   - `useTheme()` uses React's `useSyncExternalStore` to expose `{ resolved, toggleTheme }` (used by `ThemeToggle` and Sonner's `<Toaster theme={resolved} />`).
   - Listens to both `window.matchMedia('(prefers-color-scheme: dark)')` and `window.addEventListener('storage', ...)` so theme switches sync instantaneously across open browser tabs.
   - When toggling matches the current OS scheme (`target === latestSystem`), `localStorage.removeItem('color-scheme')` clears the override and restores `<meta name="color-scheme" content="light dark">`.

---

## Palette & semantic aquaculture tokens

### Core surfaces & brand

| Token                | Light (`Warm Stone`) | Dark (`Deep Pond`) | Usage                                       |
| -------------------- | -------------------- | ------------------ | ------------------------------------------- |
| `--background`       | `#fafaf9`            | `#0c0a09`          | Page canvas                                 |
| `--card`             | `#ffffff`            | `#171412`          | Cards, headers, sidebar, dialogs            |
| `--muted`            | `#f5f5f4`            | `#221f1d`          | Subtle containers, WhatsApp preview blocks  |
| `--foreground`       | `#1c1917`            | `#f5f5f4`          | Primary copy and headings                   |
| `--muted-foreground` | `#78716c`            | `#a8a29e`          | Supporting hints, units, secondary labels   |
| `--primary`          | `#134e41`            | `#2dd4a8`          | Primary CTA buttons, active icons, spinners |
| `--accent`           | `#e6f2ee`            | `#132a24`          | Active sidebar/bottom nav pill, info alerts |
| `--destructive`      | `#dc2626`            | `#f87171`          | Validation errors and destructive borders   |

### Stock & operational status tokens

Mapped into `Badge` (`src/components/ui/badge.tsx`) and `Alert` (`src/components/ui/alert.tsx`) for consistent visual meaning across Phases 2–7:

| Variant    | Meaning in domain                                       | Light bg / text                  | Dark bg / text                   |
| ---------- | ------------------------------------------------------- | -------------------------------- | -------------------------------- |
| `masuk`    | Restock, available stock (`> 0 kg`), success alerts     | `#ecfdf5` / `#065f46`            | `#064e3b66` / `#6ee7b7`          |
| `terjual`  | Completed Gurame sales                                  | `#f0f9ff` / `#075985`            | `#0c4a6e66` / `#7dd3fc`          |
| `kematian` | Fish mortality, destructive form/API error alerts       | `#fff1f2` / `#9f1239`            | `#88133766` / `#fda4af`          |
| `koreksi`  | Manual stock reconciliation, rate-limit/network warning | `#fffbeb` / `#92400e`            | `#78350f66` / `#fcd34d`          |
| `neutral`  | Zero stock (`0,00 kg`), voided/coming-soon badges       | `--muted` / `--muted-foreground` | `--muted` / `--muted-foreground` |

---

## Typography & Indonesian formatting

- **`Plus Jakarta Sans` (`--font-sans`):** Weights `400`, `500`, `600`, `700` for headings, navigation, labels, buttons, and prose.
- **`JetBrains Mono` (`--font-mono`):** Weights `400`, `500`, `600` for numbers that operators scan quickly—kilograms, headcounts (`ekor`), Rupiah prices, phone numbers, operating hours, and WhatsApp receipts.
- **Formatting helpers (`src/lib/format.ts`):**
  - `formatRupiah(45000)` → `'Rp 45.000'` (`id-ID` grouping, whole integers).
  - `formatKg(26.9)` → `'26,90'` (`id-ID` two-decimal formatting).
  - `formatDecimalInput(2.5)` → `'2,50'` and `normalizeDecimalDisplay('2.5')` → `'2,5'` (unifying Indonesian comma display and `.` → `,` normalization across admin forms alongside `parseDecimalToHundredths`).
  - `formatFishRange(3, 2.5)` → `'~7–9 ekor'`.
  - `formatMovementTimestamp(...)` and `getJakartaDateRangePreset(...)` format ledger timestamps and date ranges deterministically in `Asia/Jakarta` (`hourCycle: 'h23'`).

---

## Shared UI primitives (`src/components/ui/`)

- **Control sizing & radii:** Primary interactive controls (`Button`, `Input`, `UnitInput`, `ThemeToggle`) enforce `48px` (`min-h-12` / `size-12`) touch targets with `--radius-control: 8px`; `Card` containers use `--radius-card: 12px` and `1px` `--border`.
- **`UnitInput` (`src/components/ui/input.tsx`):** Wraps a monospaced `<input>` and trailing unit label (`Rp`, `kg`, `ekor/kg`) inside a unified focus/invalid ring container using CSS `:has(input:disabled)` and `:has(input[aria-invalid="true"])`.
- **Toast feedback:** Global `<Toaster richColors position="top-right" closeButton theme={resolved} />` in `src/app.tsx` pairs transient toast confirmations with persistent inline `Alert` banners for keyboard/screen-reader accessibility.

---

- [Documentation hub](../README.md)
- [Pond-side admin shell](admin-shell.md)
- [Front-End UI tech debt](../tech-debt.md)
