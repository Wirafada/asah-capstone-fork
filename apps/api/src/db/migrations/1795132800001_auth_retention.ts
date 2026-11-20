import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE INDEX auth_sessions_expires_at_idx ON auth_sessions(expires_at);
    CREATE INDEX password_reset_tokens_expires_at_idx ON password_reset_tokens(expires_at);
    CREATE INDEX password_reset_tokens_user_created_idx ON password_reset_tokens(user_id, created_at);
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    DROP INDEX password_reset_tokens_user_created_idx;
    DROP INDEX password_reset_tokens_expires_at_idx;
    DROP INDEX auth_sessions_expires_at_idx;
  `);
}
