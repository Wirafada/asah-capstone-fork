import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { createDeveloperHttp } from '../src/routes/developer.js';
import { createDeveloperAuthService } from '../src/services/developer-auth.service.js';
import { authConfig } from './fixtures/auth-config.js';

const baseEnv = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'https://usahagurame.example',
  ADMIN_ORIGIN: 'https://admin.usahagurame.example',
  DEVELOPER_ORIGIN: 'https://developer.usahagurame.example',
};

function buildDeveloperApp(options?: {
  accessKey?: string;
  rateLimit?: number;
  nodeEnv?: 'test' | 'production';
}) {
  const service = createDeveloperAuthService({
    ...authConfig,
    DEVELOPER_ACCESS_KEY: options?.accessKey,
  });
  const env = {
    ...baseEnv,
    NODE_ENV: options?.nodeEnv ?? baseEnv.NODE_ENV,
  };
  const developerRouter = createDeveloperHttp(
    service,
    env,
    options?.rateLimit
      ? { windowMs: 60_000, limit: options.rateLimit }
      : undefined,
  );

  return createApp(
    env,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    developerRouter,
  );
}

describe('developer portal HTTP routes', () => {
  it('allows direct access to docs when DEVELOPER_ACCESS_KEY is unset', async () => {
    const app = buildDeveloperApp();

    const session = await request(app)
      .get('/api/v1/developer/session')
      .expect(200);
    expect(session.body).toEqual({
      data: { unlocked: true, gateEnabled: false },
    });

    const docs = await request(app).get('/api/v1/developer/docs').expect(200);
    expect(docs.body.data.endpoints.length).toBeGreaterThan(10);
    expect(docs.body.data.guides.length).toBe(3);

    const spec = await request(app)
      .get('/api/v1/developer/openapi.json?download=1')
      .expect(200);
    expect(spec.headers['content-disposition']).toContain(
      'usaha-gurame-openapi.json',
    );
    expect(spec.body.openapi).toBe('3.1.0');
    expect(spec.body.paths['/health']).toBeDefined();
    expect(spec.body.components.securitySchemes.cookieAuth).toBeDefined();
    expect(
      spec.body.paths['/admin/dashboard/summary'].get.description,
    ).toContain('1827');
    expect(spec.body.paths['/admin/transactions'].post.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'X-CSRF-Protection', in: 'header' }),
      ]),
    );
  });

  it('enforces DEVELOPER_ACCESS_KEY gate, unlocks via HttpOnly cookie, and locks on logout', async () => {
    const app = buildDeveloperApp({ accessKey: 'super-secret-dev-key' });

    const initial = await request(app)
      .get('/api/v1/developer/session')
      .expect(200);
    expect(initial.body).toEqual({
      data: { unlocked: false, gateEnabled: true },
    });

    await request(app).get('/api/v1/developer/docs').expect(401);
    await request(app).get('/api/v1/developer/openapi.json').expect(401);

    await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .send({ accessKey: 'super-secret-dev-key' })
      .expect(403);

    await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'super-secret-dev-key' })
      .expect(403);

    const wrong = await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'wrong-key-value' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_DEVELOPER_KEY');

    const agent = request.agent(app);
    const unlocked = await agent
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'super-secret-dev-key' })
      .expect(200);
    expect(unlocked.body).toEqual({
      data: { unlocked: true, gateEnabled: true },
    });
    expect(unlocked.headers['set-cookie']?.[0]).toMatch(/developer_session=/);
    expect(unlocked.headers['set-cookie']?.[0]).toMatch(/HttpOnly/i);

    const session = await agent.get('/api/v1/developer/session').expect(200);
    expect(session.body).toEqual({
      data: { unlocked: true, gateEnabled: true },
    });

    const docs = await agent.get('/api/v1/developer/docs').expect(200);
    expect(docs.body.data.title).toBe('Usaha Gurame API & Developer Reference');

    await agent
      .post('/api/v1/developer/logout')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .expect(200);

    await agent.get('/api/v1/developer/docs').expect(401);
  });

  it('rate-limits repeated unlock attempts', async () => {
    const app = buildDeveloperApp({
      accessKey: 'super-secret-dev-key',
      rateLimit: 2,
    });

    await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'wrong-1' })
      .expect(401);

    await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'wrong-2' })
      .expect(401);

    const limited = await request(app)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'wrong-3' })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('allows DEVELOPER_ORIGIN in admin CSRF middleware when configured', async () => {
    const middleware = createAdminAuthMiddleware(
      {
        authenticate: async () => ({
          userId: '00000000-0000-0000-0000-000000000001',
          user: {
            id: '00000000-0000-0000-0000-000000000001',
            name: 'Admin',
            email: 'admin@example.com',
            role: 'admin',
          },
          sessionId: '00000000-0000-0000-0000-000000000002',
        }),
      },
      [baseEnv.ADMIN_ORIGIN, baseEnv.DEVELOPER_ORIGIN],
    );

    const testRouter = Router();
    let passed = false;
    testRouter.post('/test-csrf', middleware.requireCsrf, (_req, res) => {
      passed = true;
      res.json({ ok: true });
    });

    const app = createApp(baseEnv, undefined, undefined, testRouter);

    await request(app)
      .post('/api/v1/admin/inventory/test-csrf')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .expect(200);
    expect(passed).toBe(true);

    await request(app)
      .post('/api/v1/admin/inventory/test-csrf')
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Protection', '1')
      .expect(403);
  });

  it('isolates developer CSRF strictly to DEVELOPER_ORIGIN in production and binds session to key', async () => {
    const prodApp = buildDeveloperApp({
      accessKey: 'prod-secret-dev-key',
      nodeEnv: 'production',
    });

    await request(prodApp)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.CLIENT_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'prod-secret-dev-key' })
      .expect(403);

    await request(prodApp)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.ADMIN_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'prod-secret-dev-key' })
      .expect(403);

    await request(prodApp)
      .post('/api/v1/developer/auth')
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'prod-secret-dev-key' })
      .expect(403);

    await request(prodApp)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: '   ' })
      .expect(400);

    const unlocked = await request(prodApp)
      .post('/api/v1/developer/auth')
      .set('Origin', baseEnv.DEVELOPER_ORIGIN)
      .set('X-CSRF-Protection', '1')
      .send({ accessKey: 'prod-secret-dev-key' })
      .expect(200);
    expect(unlocked.headers['set-cookie']?.[0]).toMatch(/SameSite=None/i);
    expect(unlocked.headers['set-cookie']?.[0]).toMatch(/Secure/i);

    const oldService = createDeveloperAuthService({
      ...authConfig,
      DEVELOPER_ACCESS_KEY: 'prod-secret-dev-key',
    });
    const rotatedService = createDeveloperAuthService({
      ...authConfig,
      DEVELOPER_ACCESS_KEY: 'rotated-new-dev-key',
    });
    const token = await oldService.issueSessionToken();
    expect(await oldService.verifySessionToken(token)).toBe(true);
    expect(await rotatedService.verifySessionToken(token)).toBe(false);
  });
});
