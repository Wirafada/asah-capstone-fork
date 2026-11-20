import argon2 from 'argon2';
import { SignJWT, jwtVerify } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthConfig } from '../config/auth-env.js';
import { HttpError } from '../middleware/error-handler.js';

export const passwordOptions = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;
export const hashPassword = (password: string) =>
  argon2.hash(password, passwordOptions);

export const verifyPassword = (hash: string, password: string) =>
  argon2.verify(hash, password);

export const opaqueToken = () => randomBytes(32).toString('base64url');

export const tokenHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
let dummyHash: Promise<string> | undefined;
export async function verifyDummy(password: string) {
  dummyHash ??= hashPassword(opaqueToken());
  await verifyPassword(await dummyHash, password);
}

export function createJwt(
  config: Pick<
    AuthConfig,
    'JWT_SECRET' | 'JWT_ISSUER' | 'JWT_AUDIENCE' | 'ACCESS_TOKEN_TTL_SECONDS'
  >,
) {
  const secret = new TextEncoder().encode(config.JWT_SECRET);
  return {
    sign(userId: string, sessionId: string) {
      return new SignJWT({ sid: sessionId })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(userId)
        .setIssuer(config.JWT_ISSUER)
        .setAudience(config.JWT_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${config.ACCESS_TOKEN_TTL_SECONDS}s`)
        .sign(secret);
    },

    async verify(token: string) {
      try {
        const { payload } = await jwtVerify(token, secret, {
          algorithms: ['HS256'],
          issuer: config.JWT_ISSUER,
          audience: config.JWT_AUDIENCE,
          typ: 'JWT',
          requiredClaims: ['sub', 'sid', 'iat', 'exp'],
        });
        const uuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (
          !payload.sub ||
          typeof payload.sid !== 'string' ||
          !uuid.test(payload.sub) ||
          !uuid.test(payload.sid)
        )
          throw new Error('claims');
        return { userId: payload.sub, sessionId: payload.sid };
      } catch (error) {
        const expired =
          error instanceof Error &&
          'code' in error &&
          error.code === 'ERR_JWT_EXPIRED';
        throw new HttpError(
          401,
          expired ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED',
          'Sesi tidak valid atau telah berakhir. Silakan masuk kembali.',
        );
      }
    },
  };
}
