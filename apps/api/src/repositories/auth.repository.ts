import type { Pool, PoolClient } from 'pg';

export interface DbUser {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin';
}
export interface RefreshRecord {
  user_id: string;
  session_id: string;
  used_at: Date | null;
  revoked_at: Date | null;
  expires_at: Date;
}
export interface ResetRecord {
  user_id: string;
  used_at: Date | null;
  expires_at: Date;
}

export class AuthRepository {
  constructor(private readonly db: Pool | PoolClient) {}

  async findEmail(email: string) {
    return (
      await this.db.query<DbUser>('SELECT * FROM users WHERE email = $1', [
        email,
      ])
    ).rows[0];
  }

  async lockUser(id: string) {
    return (
      await this.db.query<DbUser>(
        'SELECT * FROM users WHERE id = $1 FOR UPDATE',
        [id],
      )
    ).rows[0];
  }

  async sessionUser(userId: string, sessionId: string) {
    return (
      await this.db.query<DbUser>(
        `SELECT u.* FROM users u JOIN auth_sessions s ON s.user_id = u.id
      WHERE u.id = $1 AND s.id = $2 AND s.revoked_at IS NULL AND s.expires_at > now()`,
        [userId, sessionId],
      )
    ).rows[0];
  }

  async createSession(
    userId: string,
    id: string,
    expiresAt: Date,
    hash: string,
  ) {
    await this.db.query(
      'INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)',
      [id, userId, expiresAt],
    );
    await this.addRefresh(id, hash);
  }

  async addRefresh(sessionId: string, hash: string) {
    await this.db.query(
      'INSERT INTO refresh_tokens (token_hash, session_id) VALUES ($1, $2)',
      [hash, sessionId],
    );
  }

  async findRefresh(hash: string) {
    return (
      await this.db.query<RefreshRecord>(
        `SELECT s.user_id, s.id AS session_id, r.used_at, s.revoked_at, s.expires_at
      FROM refresh_tokens r JOIN auth_sessions s ON s.id = r.session_id WHERE r.token_hash = $1`,
        [hash],
      )
    ).rows[0];
  }

  async consumeRefresh(hash: string) {
    await this.db.query(
      'UPDATE refresh_tokens SET used_at = now() WHERE token_hash = $1',
      [hash],
    );
  }

  async revokeSession(sessionId: string) {
    await this.db.query(
      'UPDATE auth_sessions SET revoked_at = coalesce(revoked_at, now()) WHERE id = $1',
      [sessionId],
    );
  }

  async revokeUserSessions(userId: string) {
    await this.db.query(
      'UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
  }

  async invalidateResets(userId: string) {
    await this.db.query(
      'UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
      [userId],
    );
  }

  async hasRecentReset(userId: string) {
    const result = await this.db.query(
      "SELECT 1 FROM password_reset_tokens WHERE user_id = $1 AND created_at > now() - interval '60 seconds' LIMIT 1",
      [userId],
    );
    return result.rows.length > 0;
  }

  async cleanupExpired() {
    // Retain consumed refresh hashes until the whole session expires for replay detection.
    await this.db.query(`DELETE FROM auth_sessions WHERE id IN (
      SELECT id FROM auth_sessions WHERE expires_at <= now()
      ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    )`);
    await this.db.query(`DELETE FROM password_reset_tokens WHERE token_hash IN (
      SELECT token_hash FROM password_reset_tokens WHERE expires_at <= now()
      ORDER BY expires_at LIMIT 500 FOR UPDATE SKIP LOCKED
    )`);
  }

  async createReset(userId: string, hash: string, expiresAt: Date) {
    await this.db.query(
      'INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [hash, userId, expiresAt],
    );
  }

  async findReset(hash: string) {
    return (
      await this.db.query<ResetRecord>(
        'SELECT user_id, used_at, expires_at FROM password_reset_tokens WHERE token_hash = $1',
        [hash],
      )
    ).rows[0];
  }

  async updatePassword(userId: string, hash: string) {
    await this.db.query(
      'UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1',
      [userId, hash],
    );
  }

  async seed(id: string, name: string, email: string, passwordHash: string) {
    return (
      (
        await this.db.query(
          'INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING id',
          [id, name, email, passwordHash],
        )
      ).rowCount === 1
    );
  }
}
