import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE OR REPLACE FUNCTION format_business_code(
      prefix text,
      seq_val bigint,
      min_width integer
    )
    RETURNS text
    LANGUAGE sql
    IMMUTABLE
    AS $$
      SELECT prefix || CASE
        WHEN length(seq_val::text) < min_width THEN lpad(seq_val::text, min_width, '0')
        ELSE seq_val::text
      END;
    $$;

    CREATE SEQUENCE IF NOT EXISTS harvest_code_seq START WITH 1 INCREMENT BY 1;
    CREATE SEQUENCE IF NOT EXISTS transaction_code_seq START WITH 1 INCREMENT BY 1;
    CREATE SEQUENCE IF NOT EXISTS inventory_movement_code_seq START WITH 1 INCREMENT BY 1;

    -- 1. harvests: add sequential business code id_panen (PN001+)
    ALTER TABLE harvests ADD COLUMN id_panen text;

    WITH numbered_harvests AS (
      SELECT id, row_number() OVER (ORDER BY harvest_date ASC, created_at ASC, id ASC) AS seq_num
      FROM harvests
    )
    UPDATE harvests h
    SET id_panen = format_business_code('PN', n.seq_num, 3)
    FROM numbered_harvests n
    WHERE h.id = n.id;

    SELECT setval(
      'harvest_code_seq',
      GREATEST(COALESCE((SELECT MAX(substring(id_panen FROM '[0-9]+$')::integer) FROM harvests), 0), 1),
      EXISTS (SELECT 1 FROM harvests)
    );

    ALTER TABLE harvests
      ALTER COLUMN id_panen SET DEFAULT format_business_code('PN', nextval('harvest_code_seq'), 3),
      ALTER COLUMN id_panen SET NOT NULL;

    ALTER TABLE harvests
      ADD CONSTRAINT harvests_id_panen_key UNIQUE (id_panen);

    -- 2. transactions: add id_transaksi (TRX0001+) and align enums to CSV
    ALTER TABLE transactions ADD COLUMN id_transaksi text;

    WITH numbered_transactions AS (
      SELECT id, row_number() OVER (ORDER BY transaction_date ASC, created_at ASC, id ASC) AS seq_num
      FROM transactions
    )
    UPDATE transactions t
    SET id_transaksi = format_business_code('TRX', n.seq_num, 4)
    FROM numbered_transactions n
    WHERE t.id = n.id;

    SELECT setval(
      'transaction_code_seq',
      GREATEST(COALESCE((SELECT MAX(substring(id_transaksi FROM '[0-9]+$')::integer) FROM transactions), 0), 1),
      EXISTS (SELECT 1 FROM transactions)
    );

    ALTER TABLE transactions
      ALTER COLUMN id_transaksi SET DEFAULT format_business_code('TRX', nextval('transaction_code_seq'), 4),
      ALTER COLUMN id_transaksi SET NOT NULL;

    ALTER TABLE transactions
      ADD CONSTRAINT transactions_id_transaksi_key UNIQUE (id_transaksi);

    ALTER TABLE transactions
      DROP CONSTRAINT IF EXISTS transactions_pickup_method_check,
      DROP CONSTRAINT IF EXISTS transactions_status_check,
      DROP CONSTRAINT IF EXISTS transactions_check;

    UPDATE transactions
    SET pickup_method = CASE pickup_method
      WHEN 'pickup_at_store' THEN 'lokasi'
      WHEN 'deliver' THEN 'antar'
      ELSE pickup_method
    END,
    status = CASE status
      WHEN 'completed' THEN 'selesai'
      WHEN 'voided' THEN 'dibatalkan'
      ELSE status
    END;

    ALTER TABLE transactions
      ALTER COLUMN status SET DEFAULT 'selesai';

    ALTER TABLE transactions
      ADD CONSTRAINT transactions_pickup_method_check
        CHECK (pickup_method IN ('lokasi', 'cod', 'antar')),
      ADD CONSTRAINT transactions_status_check
        CHECK (status IN ('selesai', 'dibatalkan')),
      ADD CONSTRAINT transactions_check
        CHECK (
          (
            status = 'selesai'
            AND void_reason IS NULL
            AND voided_at IS NULL
            AND voided_by IS NULL
          )
          OR (
            status = 'dibatalkan'
            AND void_reason IS NOT NULL
            AND length(btrim(void_reason)) > 0
            AND voided_at IS NOT NULL
            AND voided_by IS NOT NULL
          )
        );

    -- 3. inventory_movements: add id_mutasi (MS0001+), id_referensi, and align reason enum to CSV
    ALTER TABLE inventory_movements
      ADD COLUMN id_mutasi text,
      ADD COLUMN id_referensi text;

    WITH numbered_movements AS (
      SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC) AS seq_num
      FROM inventory_movements
    )
    UPDATE inventory_movements m
    SET id_mutasi = format_business_code('MS', n.seq_num, 4)
    FROM numbered_movements n
    WHERE m.id = n.id;

    UPDATE inventory_movements m
    SET id_referensi = t.id_transaksi
    FROM transactions t
    WHERE m.transaction_id = t.id;

    SELECT setval(
      'inventory_movement_code_seq',
      GREATEST(COALESCE((SELECT MAX(substring(id_mutasi FROM '[0-9]+$')::integer) FROM inventory_movements), 0), 1),
      EXISTS (SELECT 1 FROM inventory_movements)
    );

    ALTER TABLE inventory_movements
      ALTER COLUMN id_mutasi SET DEFAULT format_business_code('MS', nextval('inventory_movement_code_seq'), 4),
      ALTER COLUMN id_mutasi SET NOT NULL;

    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_id_mutasi_key UNIQUE (id_mutasi),
      ADD CONSTRAINT inventory_movements_id_referensi_check
        CHECK (id_referensi IS NULL OR length(id_referensi) <= 64);

    ALTER TABLE inventory_movements
      DROP CONSTRAINT IF EXISTS inventory_movements_reason_check,
      DROP CONSTRAINT IF EXISTS inventory_movements_check,
      DROP CONSTRAINT IF EXISTS inventory_movements_transaction_reason_chk;

    UPDATE inventory_movements
    SET reason = CASE reason
      WHEN 'restock' THEN 'masuk'
      WHEN 'sale' THEN 'terjual'
      WHEN 'mortality' THEN 'kematian'
      WHEN 'correction' THEN 'koreksi'
      WHEN 'void_reversal' THEN 'batal_transaksi'
      ELSE reason
    END;

    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_reason_check
        CHECK (reason IN ('masuk', 'kematian', 'koreksi', 'terjual', 'batal_transaksi')),
      ADD CONSTRAINT inventory_movements_check
        CHECK (
          (reason = 'masuk' AND delta_weight_kg > 0 AND delta_fish_count > 0)
          OR (reason = 'kematian' AND delta_weight_kg < 0 AND delta_fish_count < 0)
          OR (reason = 'koreksi' AND (delta_weight_kg <> 0 OR delta_fish_count <> 0))
          OR (reason = 'terjual' AND delta_weight_kg < 0 AND delta_fish_count < 0)
          OR (reason = 'batal_transaksi' AND delta_weight_kg > 0 AND delta_fish_count > 0)
        ),
      ADD CONSTRAINT inventory_movements_transaction_reason_chk
        CHECK (
          (
            reason IN ('terjual', 'batal_transaksi')
            AND transaction_id IS NOT NULL
            AND id_referensi IS NOT NULL
            AND length(btrim(id_referensi)) > 0
          )
          OR (reason NOT IN ('terjual', 'batal_transaksi') AND transaction_id IS NULL)
        );

    ALTER TABLE inventory_movements
      VALIDATE CONSTRAINT inventory_movements_transaction_id_fkey;
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    ALTER TABLE inventory_movements
      DROP CONSTRAINT IF EXISTS inventory_movements_transaction_reason_chk,
      DROP CONSTRAINT IF EXISTS inventory_movements_check,
      DROP CONSTRAINT IF EXISTS inventory_movements_reason_check,
      DROP CONSTRAINT IF EXISTS inventory_movements_id_referensi_check,
      DROP CONSTRAINT IF EXISTS inventory_movements_id_mutasi_key;

    UPDATE inventory_movements
    SET reason = CASE reason
      WHEN 'masuk' THEN 'restock'
      WHEN 'terjual' THEN 'sale'
      WHEN 'kematian' THEN 'mortality'
      WHEN 'koreksi' THEN 'correction'
      WHEN 'batal_transaksi' THEN 'void_reversal'
      ELSE reason
    END;

    ALTER TABLE inventory_movements
      DROP COLUMN IF EXISTS id_referensi,
      DROP COLUMN IF EXISTS id_mutasi;

    ALTER TABLE inventory_movements
      ADD CONSTRAINT inventory_movements_reason_check
        CHECK (reason IN ('restock', 'mortality', 'correction', 'sale', 'void_reversal')),
      ADD CONSTRAINT inventory_movements_check
        CHECK (
          (reason = 'restock' AND delta_weight_kg > 0 AND delta_fish_count > 0)
          OR (reason = 'mortality' AND delta_weight_kg < 0 AND delta_fish_count < 0)
          OR (reason = 'correction' AND (delta_weight_kg <> 0 OR delta_fish_count <> 0))
          OR (reason = 'sale' AND delta_weight_kg < 0 AND delta_fish_count < 0)
          OR (reason = 'void_reversal' AND delta_weight_kg > 0 AND delta_fish_count > 0)
        ),
      ADD CONSTRAINT inventory_movements_transaction_reason_chk
        CHECK (
          (reason IN ('sale', 'void_reversal') AND transaction_id IS NOT NULL)
          OR (reason NOT IN ('sale', 'void_reversal') AND transaction_id IS NULL)
        );

    ALTER TABLE transactions
      DROP CONSTRAINT IF EXISTS transactions_check,
      DROP CONSTRAINT IF EXISTS transactions_status_check,
      DROP CONSTRAINT IF EXISTS transactions_pickup_method_check,
      DROP CONSTRAINT IF EXISTS transactions_id_transaksi_key;

    UPDATE transactions
    SET pickup_method = CASE pickup_method
      WHEN 'lokasi' THEN 'pickup_at_store'
      WHEN 'antar' THEN 'deliver'
      ELSE pickup_method
    END,
    status = CASE status
      WHEN 'selesai' THEN 'completed'
      WHEN 'dibatalkan' THEN 'voided'
      ELSE status
    END;

    ALTER TABLE transactions
      ALTER COLUMN status SET DEFAULT 'completed',
      DROP COLUMN IF EXISTS id_transaksi;

    ALTER TABLE transactions
      ADD CONSTRAINT transactions_pickup_method_check
        CHECK (pickup_method IN ('pickup_at_store', 'cod', 'deliver')),
      ADD CONSTRAINT transactions_status_check
        CHECK (status IN ('completed', 'voided')),
      ADD CONSTRAINT transactions_check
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
        );

    ALTER TABLE harvests
      DROP CONSTRAINT IF EXISTS harvests_id_panen_key,
      DROP COLUMN IF EXISTS id_panen;

    DROP SEQUENCE IF EXISTS inventory_movement_code_seq;
    DROP SEQUENCE IF EXISTS transaction_code_seq;
    DROP SEQUENCE IF EXISTS harvest_code_seq;
    DROP FUNCTION IF EXISTS format_business_code(text, bigint, integer);
  `);
}
