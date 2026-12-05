import { SignJWT, jwtVerify } from 'jose';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthConfig } from '../config/auth-env.js';

export interface DeveloperAuthServiceConfig extends Pick<
  AuthConfig,
  'JWT_SECRET' | 'JWT_ISSUER' | 'JWT_AUDIENCE'
> {
  DEVELOPER_ACCESS_KEY?: string | undefined;
}

const DEVELOPER_SUBJECT = 'developer-portal';
const DEVELOPER_SESSION_TTL = '8h';

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function keyFingerprint(secret: string, accessKey: string): string {
  return createHmac('sha256', secret)
    .update(accessKey, 'utf8')
    .digest('base64url')
    .slice(0, 22);
}

export function createDeveloperAuthService(config: DeveloperAuthServiceConfig) {
  const secret = new TextEncoder().encode(config.JWT_SECRET);
  const developerAudience = `${config.JWT_AUDIENCE}:developer`;
  const configuredKey = config.DEVELOPER_ACCESS_KEY;
  const expectedFingerprint = configuredKey
    ? keyFingerprint(config.JWT_SECRET, configuredKey)
    : undefined;

  return {
    isGateEnabled(): boolean {
      return Boolean(configuredKey);
    },

    verifyAccessKey(candidate: string): boolean {
      if (!configuredKey) return false;
      return timingSafeEqual(
        sha256Digest(configuredKey),
        sha256Digest(candidate),
      );
    },

    async issueSessionToken(): Promise<string> {
      const claims: Record<string, string> = { scope: 'developer' };
      if (expectedFingerprint) {
        claims.kfp = expectedFingerprint;
      }
      return new SignJWT(claims)
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(DEVELOPER_SUBJECT)
        .setIssuer(config.JWT_ISSUER)
        .setAudience(developerAudience)
        .setIssuedAt()
        .setExpirationTime(DEVELOPER_SESSION_TTL)
        .sign(secret);
    },

    async verifySessionToken(token: string): Promise<boolean> {
      try {
        const { payload } = await jwtVerify(token, secret, {
          algorithms: ['HS256'],
          issuer: config.JWT_ISSUER,
          audience: developerAudience,
          subject: DEVELOPER_SUBJECT,
          typ: 'JWT',
          requiredClaims: ['sub', 'scope', 'iat', 'exp'],
        });
        if (payload.scope !== 'developer') return false;
        if (expectedFingerprint) {
          if (typeof payload.kfp !== 'string') return false;
          const actualBuf = Buffer.from(payload.kfp, 'utf8');
          const expectedBuf = Buffer.from(expectedFingerprint, 'utf8');
          if (
            actualBuf.length !== expectedBuf.length ||
            !timingSafeEqual(actualBuf, expectedBuf)
          ) {
            return false;
          }
        }
        return true;
      } catch {
        return false;
      }
    },
  };
}

export type DeveloperAuthService = ReturnType<
  typeof createDeveloperAuthService
>;
