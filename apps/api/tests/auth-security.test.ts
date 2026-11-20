import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { parseAuthEnvironment } from '../src/config/auth-env.js';
import {
  createJwt,
  hashPassword,
  verifyPassword,
} from '../src/services/auth-crypto.js';
import {
  changePasswordSchema,
  loginSchema,
  newPasswordSchema,
  resetPasswordSchema,
} from '../src/validation/auth.js';
import { authConfig } from './fixtures/auth-config.js';
import { assertDedicatedTestDatabase } from './fixtures/test-database.js';

describe('database test isolation', () => {
  const application =
    'postgresql://test:private-value@localhost:5432/application';
  const test = 'postgresql://test:private-value@localhost:5432/auth_tests';
  it('requires an explicit separate database without exposing connection values', () => {
    expect(assertDedicatedTestDatabase(application, test)).toBe(test);
    expect(() => assertDedicatedTestDatabase(application, application)).toThrow(
      /berbeda/,
    );
    expect(() =>
      assertDedicatedTestDatabase(application, application),
    ).not.toThrow(/private-value/);
    expect(() => assertDedicatedTestDatabase(application, undefined)).toThrow(
      /TEST_DATABASE_URL/,
    );
    expect(() => assertDedicatedTestDatabase(application, 'not-a-uri')).toThrow(
      /URI PostgreSQL/,
    );
  });
  it.each([
    'database=application',
    'dbname=application',
    'options=-c%20search_path=public',
  ])('rejects connection overrides: %s', (parameter) => {
    expect(() =>
      assertDedicatedTestDatabase(application, `${test}?${parameter}`),
    ).toThrow(/tidak diizinkan/);
  });
});

describe('passwords and request schemas', () => {
  it('stores independently salted Argon2id hashes with the approved cost', async () => {
    const password = ' kata sandi panjang 🐟 ';
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword(first, password)).toBe(true);
    expect(await verifyPassword(first, password.trim())).toBe(false);
  });
  it.each(['x'.repeat(14), 'x'.repeat(129), '🐟'.repeat(14)])(
    'rejects invalid new-password length',
    (password) => {
      expect(newPasswordSchema.validate(password).error).toBeDefined();
    },
  );
  it.each([
    'x'.repeat(15),
    'x'.repeat(128),
    '🐟'.repeat(15),
    '                ',
  ])('accepts allowed characters without trimming', (password) => {
    expect(newPasswordSchema.validate(password).value).toBe(password);
    expect(newPasswordSchema.validate(password).error).toBeUndefined();
  });
  it('normalizes only email and rejects unknown keys', () => {
    expect(
      loginSchema.validate({
        email: '  ADMIN@EXAMPLE.TEST ',
        password: ' password ',
      }).value,
    ).toEqual({ email: 'admin@example.test', password: ' password ' });
    expect(
      loginSchema.validate({
        email: 'admin@example.test',
        password: 'x',
        role: 'admin',
      }).error,
    ).toBeDefined();
    expect(loginSchema.validate(undefined).error).toBeDefined();
  });
  it('requires matching password confirmation and a valid reset token', () => {
    expect(
      changePasswordSchema.validate({
        currentPassword: 'old',
        newPassword: 'a long new password',
        confirmPassword: 'different',
      }).error,
    ).toBeDefined();
    expect(
      resetPasswordSchema.validate({
        token: 'bad',
        newPassword: 'a long new password',
        confirmPassword: 'a long new password',
      }).error,
    ).toBeDefined();
  });
});

describe('JWT verification', () => {
  const jwt = createJwt(authConfig);
  const userId = randomUUID();
  const sessionId = randomUUID();
  it('issues a 15-minute token tied to a user and session', async () => {
    const token = await jwt.sign(userId, sessionId);
    expect(await jwt.verify(token)).toEqual({ userId, sessionId });
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1]!, 'base64url').toString(),
    );
    expect(payload.exp - payload.iat).toBe(900);
  });
  it('rejects a tampered signature', async () => {
    const token = await jwt.sign(userId, sessionId);
    const parts = token.split('.');
    parts[2] = `${parts[2]![0] === 'a' ? 'b' : 'a'}${parts[2]!.slice(1)}`;
    await expect(jwt.verify(parts.join('.'))).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
  });
  it.each(['expiry', 'issuer', 'audience', 'algorithm', 'session'])(
    'rejects invalid %s',
    async (kind) => {
      const token = await new SignJWT({
        sid: kind === 'session' ? 'not-a-uuid' : sessionId,
      })
        .setProtectedHeader({
          alg: kind === 'algorithm' ? 'HS384' : 'HS256',
          typ: 'JWT',
        })
        .setSubject(userId)
        .setIssuedAt()
        .setIssuer(kind === 'issuer' ? 'wrong' : authConfig.JWT_ISSUER)
        .setAudience(kind === 'audience' ? 'wrong' : authConfig.JWT_AUDIENCE)
        .setExpirationTime(
          kind === 'expiry' ? Math.floor(Date.now() / 1000) - 10 : '15m',
        )
        .sign(new TextEncoder().encode(authConfig.JWT_SECRET));
      await expect(jwt.verify(token)).rejects.toMatchObject({
        code: kind === 'expiry' ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED',
      });
    },
  );
});

describe('authentication environment', () => {
  function environment(): NodeJS.ProcessEnv {
    const { rates, ...config } = authConfig;
    return {
      ...Object.fromEntries(
        Object.entries(config).map(([key, value]) => [key, String(value)]),
      ),
      ...Object.fromEntries(
        Object.entries(rates).flatMap(([key, value]) => [
          [`${key}_RATE_LIMIT`, String(value.limit)],
          [`${key}_RATE_WINDOW_SECONDS`, String(value.windowMs / 1000)],
        ]),
      ),
    };
  }
  it('requires explicit infrastructure settings and rate limits', () => {
    expect(() => parseAuthEnvironment({})).toThrow(/DATABASE_URL/);
    expect(() =>
      parseAuthEnvironment({ ...environment(), LOGIN_RATE_LIMIT: '' }),
    ).toThrow(/LOGIN_RATE_LIMIT/);
    expect(parseAuthEnvironment(environment())).toMatchObject(authConfig);
  });
  it('requires encrypted SMTP in production while allowing local SMTP', () => {
    const input = {
      ...environment(),
      SMTP_SECURE: 'false',
      SMTP_REQUIRE_TLS: 'false',
    };
    expect(() =>
      parseAuthEnvironment({ ...input, NODE_ENV: 'production' }),
    ).toThrow(/SMTP/);
    expect(() =>
      parseAuthEnvironment({ ...input, NODE_ENV: 'development' }),
    ).not.toThrow();
    expect(() =>
      parseAuthEnvironment({
        ...input,
        NODE_ENV: 'production',
        SMTP_REQUIRE_TLS: 'true',
      }),
    ).not.toThrow();
    expect(() =>
      parseAuthEnvironment({
        ...input,
        NODE_ENV: 'production',
        SMTP_SECURE: 'true',
      }),
    ).not.toThrow();
  });

  it('rejects short signing secrets without exposing them', () => {
    expect(() =>
      parseAuthEnvironment({ ...environment(), JWT_SECRET: 'private-value' }),
    ).toThrow(/JWT_SECRET/);
    expect(() =>
      parseAuthEnvironment({ ...environment(), JWT_SECRET: 'private-value' }),
    ).not.toThrow(/private-value/);
  });
  it('rejects partial SMTP credentials and unapproved lifetimes', () => {
    expect(() =>
      parseAuthEnvironment({ ...environment(), SMTP_USER: 'test' }),
    ).toThrow();
    expect(() =>
      parseAuthEnvironment({
        ...environment(),
        ACCESS_TOKEN_TTL_SECONDS: '3600',
      }),
    ).toThrow(/ACCESS_TOKEN_TTL_SECONDS/);
  });
  it.each(['omitted', 'blank'])('allows all SMTP settings to be %s', (mode) => {
    const input = environment();
    for (const key of [
      'SMTP_HOST',
      'SMTP_PORT',
      'SMTP_SECURE',
      'SMTP_REQUIRE_TLS',
      'SMTP_USER',
      'SMTP_PASSWORD',
      'MAIL_FROM',
    ]) {
      if (mode === 'blank') input[key] = '';
      else delete input[key];
    }
    const config = parseAuthEnvironment(input);
    expect(config.DATABASE_URL).toBe(authConfig.DATABASE_URL);
    expect(config.SMTP_HOST).toBeUndefined();
    expect(config.MAIL_FROM).toBeUndefined();
  });
  it('rejects partial SMTP connection settings instead of guessing missing values', () => {
    expect(() =>
      parseAuthEnvironment({ ...environment(), SMTP_PORT: '' }),
    ).toThrow(/SMTP_PORT/);
    expect(() =>
      parseAuthEnvironment({ ...environment(), MAIL_FROM: '' }),
    ).toThrow(/MAIL_FROM/);
  });
});
