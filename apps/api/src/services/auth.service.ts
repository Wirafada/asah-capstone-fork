import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { AuthConfig } from '../config/auth-env.js';
import { transaction } from '../db/pool.js';
import { HttpError } from '../middleware/error-handler.js';
import {
  AuthRepository,
  type DbUser,
} from '../repositories/auth.repository.js';
import {
  createJwt,
  hashPassword,
  opaqueToken,
  tokenHash,
  verifyDummy,
  verifyPassword,
} from './auth-crypto.js';
import type { RecoveryMailer } from './mailer.js';

export interface AuthIdentity {
  userId: string;
  sessionId: string;
}
export const publicUser = (user: DbUser) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

const unauthenticated = () =>
  new HttpError(
    401,
    'UNAUTHENTICATED',
    'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.',
  );

const invalidReset = () =>
  new HttpError(
    400,
    'INVALID_RESET_TOKEN',
    'Tautan pemulihan tidak valid atau telah kedaluwarsa. Silakan minta tautan baru.',
  );

export function createAuthService(
  pool: Pool,
  config: AuthConfig,
  clientOrigin: string,
  mailer: RecoveryMailer | undefined,
) {
  const repository = new AuthRepository(pool);
  const jwt = createJwt(config);
  const atomic = <T>(run: (repo: AuthRepository) => Promise<T>) =>
    transaction(pool, (client) => run(new AuthRepository(client)));

  async function tokens(
    user: DbUser,
    sessionId: string,
    refreshToken: string,
    expiresAt: Date,
  ) {
    return {
      user: publicUser(user),
      accessToken: await jwt.sign(user.id, sessionId),
      expiresIn: config.ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      expiresAt,
    };
  }
  return {
    recoveryAvailable: !!mailer,
    async login(email: string, password: string) {
      const candidate = await repository.findEmail(email);
      if (!candidate) {
        await verifyDummy(password);
        throw new HttpError(
          401,
          'INVALID_CREDENTIALS',
          'Email atau kata sandi salah.',
        );
      }
      return atomic(async (repo) => {
        const user = await repo.lockUser(candidate.id);
        if (!user || !(await verifyPassword(user.password_hash, password)))
          throw new HttpError(
            401,
            'INVALID_CREDENTIALS',
            'Email atau kata sandi salah.',
          );
        const sessionId = randomUUID();
        const refreshToken = opaqueToken();
        const expiresAt = new Date(
          Date.now() + config.REFRESH_TOKEN_TTL_SECONDS * 1000,
        );
        await repo.createSession(
          user.id,
          sessionId,
          expiresAt,
          tokenHash(refreshToken),
        );
        return tokens(user, sessionId, refreshToken, expiresAt);
      });
    },

    async refresh(refreshToken: string) {
      const hash = tokenHash(refreshToken);
      const candidate = await repository.findRefresh(hash);
      if (!candidate) throw unauthenticated();
      const result = await atomic(async (repo) => {
        const user = await repo.lockUser(candidate.user_id);
        const record = await repo.findRefresh(hash);
        if (
          !user ||
          !record ||
          record.revoked_at ||
          record.expires_at.getTime() <= Date.now()
        )
          return null;
        if (record.used_at) {
          await repo.revokeSession(record.session_id);
          return null; // Commit revocation before returning the authentication error.
        }
        const replacement = opaqueToken();
        await repo.consumeRefresh(hash);
        await repo.addRefresh(record.session_id, tokenHash(replacement));
        return tokens(user, record.session_id, replacement, record.expires_at);
      });
      if (!result) throw unauthenticated();
      return result;
    },

    async logout(refreshToken: string | undefined) {
      if (!refreshToken) return;
      const record = await repository.findRefresh(tokenHash(refreshToken));
      if (!record) return;
      await atomic(async (repo) => {
        await repo.lockUser(record.user_id);
        await repo.revokeSession(record.session_id);
      });
    },

    async authenticate(token: string) {
      const identity = await jwt.verify(token);
      const user = await repository.sessionUser(
        identity.userId,
        identity.sessionId,
      );
      if (!user) throw unauthenticated();
      return { ...identity, user: publicUser(user) };
    },

    async changePassword(
      identity: AuthIdentity,
      currentPassword: string,
      newPassword: string,
    ) {
      await atomic(async (repo) => {
        const user = await repo.lockUser(identity.userId);
        if (
          !user ||
          !(await repo.sessionUser(identity.userId, identity.sessionId))
        )
          throw unauthenticated();
        if (!(await verifyPassword(user.password_hash, currentPassword)))
          throw new HttpError(
            400,
            'INCORRECT_PASSWORD',
            'Kata sandi saat ini salah.',
            [
              {
                path: 'body.currentPassword',
                message: 'Kata sandi saat ini salah.',
              },
            ],
          );
        await repo.updatePassword(user.id, await hashPassword(newPassword));
        await repo.revokeUserSessions(user.id);
        await repo.invalidateResets(user.id);
      });
    },

    async requestReset(email: string) {
      if (!mailer)
        throw new HttpError(
          503,
          'RECOVERY_UNAVAILABLE',
          'Pemulihan kata sandi melalui email belum tersedia. Silakan hubungi admin.',
        );
      const candidate = await repository.findEmail(email);
      if (!candidate) return;
      const resetToken = opaqueToken();
      const created = await atomic(async (repo) => {
        const user = await repo.lockUser(candidate.id);
        if (!user || (await repo.hasRecentReset(user.id))) return false;
        await repo.createReset(
          user.id,
          tokenHash(resetToken),
          new Date(Date.now() + config.PASSWORD_RESET_TTL_SECONDS * 1000),
        );
        return true;
      });
      if (created)
        await mailer.sendReset(
          email,
          `${clientOrigin}/reset-password#token=${resetToken}`,
        );
    },

    async resetPassword(resetToken: string, newPassword: string) {
      const hash = tokenHash(resetToken);
      const candidate = await repository.findReset(hash);
      if (!candidate) throw invalidReset();
      await atomic(async (repo) => {
        const user = await repo.lockUser(candidate.user_id);
        const record = await repo.findReset(hash);
        if (
          !user ||
          !record ||
          record.used_at ||
          record.expires_at.getTime() <= Date.now()
        )
          throw invalidReset();
        await repo.updatePassword(user.id, await hashPassword(newPassword));
        await repo.revokeUserSessions(user.id);
        await repo.invalidateResets(user.id);
      });
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
