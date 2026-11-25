import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE harvests (
      id uuid PRIMARY KEY,
      harvest_date date NOT NULL,
      fish_count integer NOT NULL CHECK (fish_count > 0),
      weight_kg numeric(10,2) NOT NULL CHECK (weight_kg > 0),
      pond_location text NOT NULL DEFAULT '' CHECK (length(pond_location) <= 120),
      notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 1000),
      created_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE INDEX harvests_date_created_idx
      ON harvests (harvest_date DESC, created_at DESC, id DESC);

    DO $$
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      CREATE INDEX IF NOT EXISTS harvests_pond_location_trgm_idx
        ON harvests USING gin (pond_location gin_trgm_ops);
    EXCEPTION
      WHEN insufficient_privilege OR undefined_file OR feature_not_supported THEN
        NULL;
    END
    $$;
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql('DROP TABLE harvests;');
}
