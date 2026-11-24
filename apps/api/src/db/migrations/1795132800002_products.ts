import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE products (
      id uuid PRIMARY KEY,
      slug text NOT NULL UNIQUE DEFAULT 'gurame-segar',
      name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
      description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
      price_per_kg_idr bigint NOT NULL CHECK (price_per_kg_idr > 0),
      avg_fish_per_kg numeric(5,2) NOT NULL CHECK (avg_fish_per_kg > 0),
      min_order_kg numeric(6,2) NOT NULL DEFAULT 1.00 CHECK (min_order_kg > 0),
      low_stock_threshold_kg numeric(10,2) NOT NULL DEFAULT 10.00 CHECK (low_stock_threshold_kg >= 0),
      available_weight_kg numeric(10,2) NOT NULL DEFAULT 0 CHECK (available_weight_kg >= 0),
      available_fish_count integer NOT NULL DEFAULT 0 CHECK (available_fish_count >= 0),
      image_url text,
      whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^62[0-9]{7,13}$'),
      store_address text NOT NULL DEFAULT '' CHECK (length(store_address) <= 500),
      operating_hours text NOT NULL DEFAULT '' CHECK (length(operating_hours) <= 200),
      is_active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql('DROP TABLE products;');
}
