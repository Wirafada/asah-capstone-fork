import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE inventory_movements (
      id uuid PRIMARY KEY,
      product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      transaction_id uuid,
      reason text NOT NULL CHECK (
        reason IN ('restock', 'mortality', 'correction', 'sale', 'void_reversal')
      ),
      delta_weight_kg numeric(10,2) NOT NULL,
      delta_fish_count integer NOT NULL,
      balance_weight_kg numeric(10,2) NOT NULL CHECK (balance_weight_kg >= 0),
      balance_fish_count integer NOT NULL CHECK (balance_fish_count >= 0),
      notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 500),
      created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (reason = 'restock' AND delta_weight_kg > 0 AND delta_fish_count > 0)
        OR (reason = 'mortality' AND delta_weight_kg < 0 AND delta_fish_count < 0)
        OR (reason = 'correction' AND (delta_weight_kg <> 0 OR delta_fish_count <> 0))
        OR (reason = 'sale' AND delta_weight_kg < 0 AND delta_fish_count < 0)
        OR (reason = 'void_reversal' AND delta_weight_kg > 0 AND delta_fish_count > 0)
      )
    );

    CREATE INDEX inventory_movements_product_created_idx
      ON inventory_movements (product_id, created_at DESC, id DESC);

    CREATE INDEX inventory_movements_reason_created_idx
      ON inventory_movements (product_id, reason, created_at DESC, id DESC);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql('DROP TABLE inventory_movements;');
}
