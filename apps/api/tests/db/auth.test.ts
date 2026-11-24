import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createApp } from '../../src/app.js';
import { AuthRepository } from '../../src/repositories/auth.repository.js';
import { migrate } from '../../src/db/migrate.js';
import { createAuthHttp } from '../../src/routes/auth.js';
import { createAuthService } from '../../src/services/auth.service.js';
import { tokenHash } from '../../src/services/auth-crypto.js';
import { seedAdmin } from '../../src/services/seed-admin.js';
import { authConfig } from '../fixtures/auth-config.js';
import { assertDedicatedTestDatabase } from '../fixtures/test-database.js';

const connection = assertDedicatedTestDatabase(
  process.env.DATABASE_URL,
  process.env.TEST_DATABASE_URL,
);

// Isolate all test writes in a generated schema within the supplied existing test DB.
const schema = `auth_test_${randomUUID().replaceAll('-', '')}`;
const adminPool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
});
const pool = new Pool({
  connectionString: connection,
  connectionTimeoutMillis: 5000,
  options: `-c search_path=${schema}`,
});
const mailer = {
  sendReset: vi
    .fn<(email: string, url: string) => Promise<void>>()
    .mockResolvedValue(undefined),
};
const service = createAuthService(
  pool,
  { ...authConfig, DATABASE_URL: connection },
  'http://localhost:5173',
  mailer,
);
const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};
const http = createAuthHttp(service, authConfig, environment);
const app = createApp(environment, http.router);
const email = 'admin@example.test';
const password = 'original password for tests';
const newPassword = 'replacement password for tests';
const seed = {
  ADMIN_NAME: 'Admin',
  ADMIN_EMAIL: email,
  ADMIN_PASSWORD: password,
};
const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };
let schemaCreated = false;
beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await migrate(pool, 'up', schema);
});
beforeEach(async () => {
  await pool.query(
    'TRUNCATE password_reset_tokens, refresh_tokens, auth_sessions, users CASCADE',
  );
  mailer.sendReset.mockReset().mockResolvedValue(undefined);
  await seedAdmin(pool, seed);
});
afterAll(async () => {
  await http.drain();
  await pool.end();
  try {
    if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminPool.end();
  }
});

describe('PostgreSQL authentication integration', () => {
  it('supports migration down/up and enforces normalized unique emails', async () => {
    while ((await migrate(pool, 'down', schema)).length > 0) {
      // Roll back every migration to verify clean teardown and re-creation.
    }
    await migrate(pool, 'up', schema);
    expect(await seedAdmin(pool, seed)).toBe(true);
    const user = (await pool.query('SELECT * FROM users')).rows[0];
    await expect(
      pool.query(
        'INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4)',
        [randomUUID(), 'Duplicate', email, user.password_hash],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(
        'INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4)',
        [randomUUID(), 'Uppercase', 'UPPER@EXAMPLE.TEST', user.password_hash],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
  it('never overwrites a seeded password or name', async () => {
    const before = (await pool.query('SELECT password_hash,name FROM users'))
      .rows[0];
    expect(
      await seedAdmin(pool, {
        ...seed,
        ADMIN_NAME: 'Changed',
        ADMIN_PASSWORD: newPassword,
      }),
    ).toBe(false);
    expect(
      (await pool.query('SELECT password_hash,name FROM users')).rows[0],
    ).toEqual(before);
  });
  it('returns identical credential failures for unknown emails and incorrect passwords', async () => {
    const first = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: 'missing@example.test', password })
      .expect(401);
    const second = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email, password: 'wrong' })
      .expect(401);
    expect(first.body).toEqual(second.body);
  });
  it('logs in, restores through a rotated cookie, accesses /me, and logs out', async () => {
    const agent = request.agent(app);
    const loggedIn = await agent
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email, password })
      .expect(200);
    const firstCookie = loggedIn.headers['set-cookie']![0];
    const refreshed = await agent
      .post('/api/v1/auth/refresh')
      .set(csrf)
      .expect(200);
    expect(refreshed.headers['set-cookie']![0]).not.toBe(firstCookie);
    await agent
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`)
      .expect(200);
    await agent.post('/api/v1/auth/logout').set(csrf).expect(200);
    await agent
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`)
      .expect(401);
    await agent.post('/api/v1/auth/refresh').set(csrf).expect(401);
  });
  it('revokes a session on refresh replay and stores only hashed refresh tokens', async () => {
    const login = await service.login(email, password);
    const stored = (await pool.query('SELECT token_hash FROM refresh_tokens'))
      .rows[0].token_hash;
    expect(stored).toBe(tokenHash(login.refreshToken));
    expect(stored).not.toBe(login.refreshToken);
    const next = await service.refresh(login.refreshToken);
    await expect(service.refresh(login.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    await expect(service.refresh(next.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    await expect(service.authenticate(next.accessToken)).rejects.toMatchObject({
      status: 401,
    });
  });
  it('serializes concurrent refreshes; only one consumes the token and replay revokes the family', async () => {
    const login = await service.login(email, password);
    const results = await Promise.allSettled([
      service.refresh(login.refreshToken),
      service.refresh(login.refreshToken),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      (await pool.query('SELECT revoked_at FROM auth_sessions')).rows[0]
        .revoked_at,
    ).not.toBeNull();
  });
  it('enforces the original seven-day expiry even after refresh', async () => {
    const login = await service.login(email, password);
    const next = await service.refresh(login.refreshToken);
    expect(next.expiresAt).toEqual(login.expiresAt);
    await pool.query(
      "UPDATE auth_sessions SET expires_at = now() - interval '1 second'",
    );
    await expect(service.refresh(next.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    await expect(service.authenticate(next.accessToken)).rejects.toMatchObject({
      status: 401,
    });
  });
  it('requires the current password and revokes every session on password change', async () => {
    const first = await service.login(email, password);
    const second = await service.login(email, password);
    const identity = await service.authenticate(first.accessToken);
    await expect(
      service.changePassword(identity, 'wrong', newPassword),
    ).rejects.toMatchObject({ code: 'INCORRECT_PASSWORD' });
    await service.changePassword(identity, password, newPassword);
    for (const login of [first, second]) {
      await expect(
        service.authenticate(login.accessToken),
      ).rejects.toMatchObject({ status: 401 });
      await expect(service.refresh(login.refreshToken)).rejects.toMatchObject({
        status: 401,
      });
    }
    await expect(service.login(email, password)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    await expect(service.login(email, newPassword)).resolves.toBeDefined();
  });
  it('does not send email for an unknown account and builds links from the configured origin', async () => {
    await service.requestReset('unknown@example.test');
    expect(mailer.sendReset).not.toHaveBeenCalled();
    await service.requestReset(email);
    const link = mailer.sendReset.mock.calls[0]![1];
    expect(link).toMatch(/^http:\/\/localhost:5173\/reset-password#token=/);
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get(
      'token',
    )!;
    expect(
      (await pool.query('SELECT token_hash FROM password_reset_tokens')).rows[0]
        .token_hash,
    ).toBe(tokenHash(token));
  });
  it('preserves earlier links until a successful reset invalidates all links and sessions', async () => {
    const login = await service.login(email, password);
    await service.requestReset(email);
    const oldToken = new URLSearchParams(
      new URL(mailer.sendReset.mock.calls[0]![1]).hash.slice(1),
    ).get('token')!;
    await pool.query(
      "UPDATE password_reset_tokens SET created_at = now() - interval '61 seconds'",
    );
    await service.requestReset(email);
    const token = new URLSearchParams(
      new URL(mailer.sendReset.mock.calls[1]![1]).hash.slice(1),
    ).get('token')!;
    expect(
      (
        await pool.query(
          'SELECT used_at FROM password_reset_tokens WHERE token_hash = $1',
          [tokenHash(oldToken)],
        )
      ).rows[0].used_at,
    ).toBeNull();
    const result = await request(app)
      .post('/api/v1/auth/reset-password')
      .set(csrf)
      .send({ token, newPassword, confirmPassword: newPassword })
      .expect(200);
    expect(result.body.data.message).toMatch(/berhasil/);
    await expect(
      service.resetPassword(oldToken, password),
    ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
    await expect(service.resetPassword(token, password)).rejects.toMatchObject({
      code: 'INVALID_RESET_TOKEN',
    });
    await expect(service.authenticate(login.accessToken)).rejects.toMatchObject(
      { status: 401 },
    );
    await expect(service.login(email, newPassword)).resolves.toBeDefined();
  });
  it('serializes account recovery cooldowns and preserves links when SMTP fails', async () => {
    await Promise.all([
      service.requestReset(email),
      service.requestReset(email),
    ]);
    expect(mailer.sendReset).toHaveBeenCalledOnce();
    const token = new URLSearchParams(
      new URL(mailer.sendReset.mock.calls[0]![1]).hash.slice(1),
    ).get('token')!;
    await pool.query(
      "UPDATE password_reset_tokens SET created_at = now() - interval '61 seconds'",
    );
    mailer.sendReset.mockRejectedValueOnce(new Error('SMTP unavailable'));
    await expect(service.requestReset(email)).rejects.toThrow(
      'SMTP unavailable',
    );
    await service.resetPassword(token, newPassword);
    await expect(service.login(email, newPassword)).resolves.toBeDefined();
  });

  it('cleans expired records while retaining active replay detection', async () => {
    const expired = await service.login(email, password);
    const active = await service.login(email, password);
    const next = await service.refresh(active.refreshToken);
    await service.requestReset(email);
    await pool.query(
      "UPDATE auth_sessions SET expires_at = now() - interval '1 second' WHERE id = (SELECT session_id FROM refresh_tokens WHERE token_hash = $1)",
      [tokenHash(expired.refreshToken)],
    );
    await pool.query(
      "UPDATE password_reset_tokens SET expires_at = now() - interval '1 second'",
    );
    await new AuthRepository(pool).cleanupExpired();
    expect((await pool.query('SELECT * FROM auth_sessions')).rows).toHaveLength(
      1,
    );
    expect(
      (await pool.query('SELECT * FROM refresh_tokens')).rows,
    ).toHaveLength(2);
    expect(
      (await pool.query('SELECT * FROM password_reset_tokens')).rows,
    ).toHaveLength(0);
    await expect(service.refresh(active.refreshToken)).rejects.toMatchObject({
      status: 401,
    });
    await expect(service.authenticate(next.accessToken)).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rejects expired reset links and only allows one concurrent reset', async () => {
    await service.requestReset(email);
    const first = new URLSearchParams(
      new URL(mailer.sendReset.mock.calls[0]![1]).hash.slice(1),
    ).get('token')!;
    await pool.query(
      "UPDATE password_reset_tokens SET expires_at = now() - interval '1 second'",
    );
    await expect(
      service.resetPassword(first, newPassword),
    ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
    await pool.query(
      "UPDATE password_reset_tokens SET created_at = now() - interval '61 seconds'",
    );
    await service.requestReset(email);
    const token = new URLSearchParams(
      new URL(mailer.sendReset.mock.calls[1]![1]).hash.slice(1),
    ).get('token')!;
    const results = await Promise.allSettled([
      service.resetPassword(token, newPassword),
      service.resetPassword(token, newPassword),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
  });
});
