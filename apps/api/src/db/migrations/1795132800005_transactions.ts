import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE transactions (
      id uuid PRIMARY KEY,
      product_id uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
      transaction_date date NOT NULL,
      fish_count integer NOT NULL CHECK (fish_count > 0),
      weight_kg numeric(10,2) NOT NULL CHECK (weight_kg > 0),
      price_per_kg_idr bigint NOT NULL CHECK (price_per_kg_idr > 0),
      cash_inflow_idr bigint NOT NULL CHECK (cash_inflow_idr >= 0),
      pickup_method text NOT NULL CHECK (
        pickup_method IN ('pickup_at_store', 'cod', 'deliver')
      ),
      buyer_name text NOT NULL DEFAULT '' CHECK (length(buyer_name) <= 120),
      notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
      status text NOT NULL DEFAULT 'completed' CHECK (
        status IN ('completed', 'voided')
      ),
      void_reason text CHECK (void_reason IS NULL OR length(void_reason) <= 500),
      voided_at timestamptz,
      voided_by uuid REFERENCES users(id) ON DELETE RESTRICT,
      created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK (
        (
          status = 'completed'
          AND void_reason IS NULL
          AND voided_at IS NULL
          AND voided_by IS NULL
        )
        OR (
          status = 'voided'
          AND void_reason IS NOT NULL
          AND length(btrim(void_reason)) > 0
          AND voided_at IS NOT NULL
          AND voided_by IS NOT NULL
        )
      )
    );

    CREATE INDEX transactions_date_created_idx
      ON transactions (transaction_date DESC, created_at DESC, id DESC);

    CREATE INDEX transactions_status_date_idx
      ON transactions (status, transaction_date DESC, created_at DESC, id DESC);

    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_transaction_id_fkey
      FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE RESTRICT
      NOT VALID;

    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_transaction_reason_chk
      CHECK (
        (reason IN ('sale', 'void_reversal') AND transaction_id IS NOT NULL)
        OR (reason NOT IN ('sale', 'void_reversal') AND transaction_id IS NULL)
      );

    DROP INDEX IF EXISTS inventory_movements_transaction_id_idx;

    CREATE UNIQUE INDEX inventory_movements_transaction_reason_uidx
      ON inventory_movements (transaction_id, reason)
      WHERE transaction_id IS NOT NULL;
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM transactions) THEN
        RAISE EXCEPTION 'Cannot roll back transactions migration while transaction rows exist';
      END IF;
    END
    $$;

    DROP INDEX IF EXISTS inventory_movements_transaction_reason_uidx;
    ALTER TABLE inventory_movements
      DROP CONSTRAINT IF EXISTS inventory_movements_transaction_reason_chk;
    ALTER TABLE inventory_movements
      DROP CONSTRAINT IF EXISTS inventory_movements_transaction_id_fkey;
    DROP TABLE transactions;
  `);
}
