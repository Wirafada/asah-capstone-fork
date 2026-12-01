import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { HttpError } from '../src/middleware/error-handler.js';
import { createAuthHttp } from '../src/routes/auth.js';
import type { AuthService } from '../src/services/auth.service.js';
import { authConfig } from './fixtures/auth-config.js';

const user = {
  id: 'user',
  name: 'Admin',
  email: 'admin@example.test',
  role: 'admin' as const,
};
const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};
function setup(
  production = false,
  loginLimit = 100,
  recoveryAvailable = true,
  refreshLimit = 100,
) {
  const service = {
    recoveryAvailable,
    login: vi.fn().mockResolvedValue({
      user,
      accessToken: 'access-jwt',
      expiresIn: 900,
      refreshToken: 'r'.repeat(43),
      expiresAt: new Date(Date.now() + 604800000),
    }),
    refresh: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    authenticate: vi
      .fn()
      .mockResolvedValue({ user, userId: user.id, sessionId: 'session' }),
    changePassword: vi.fn().mockResolvedValue(undefined),
    requestReset: vi.fn().mockResolvedValue(undefined),
    resetPassword: vi.fn().mockResolvedValue(undefined),
  } satisfies AuthService;
  const config = {
    ...authConfig,
    rates: {
      ...authConfig.rates,
      LOGIN: { limit: loginLimit, windowMs: 60000 },
      REFRESH: { limit: refreshLimit, windowMs: 60000 },
    },
  };
  const http = createAuthHttp(service, config, {
    ...environment,
    NODE_ENV: production ? 'production' : 'test',
  });
  return { service, http, app: createApp(environment, http.router) };
}
const csrf = { 'X-CSRF-Protection': '1', Origin: environment.CLIENT_ORIGIN };
describe('authentication HTTP contract', () => {
  it('keeps login available and reports recovery unavailable without looking up accounts when SMTP is disabled', async () => {
    const { app, service } = setup(false, 100, false);
    await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: user.email, password: 'password' })
      .expect(200);
    const first = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set(csrf)
      .send({ email: user.email })
      .expect(503);
    const second = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set(csrf)
      .send({ email: 'unknown@example.test' })
      .expect(503);
    expect(first.body).toEqual(second.body);
    expect(first.body.error.code).toBe('RECOVERY_UNAVAILABLE');
    expect(service.requestReset).not.toHaveBeenCalled();
  });
  it('returns public account data and a protected cookie without leaking refresh tokens', async () => {
    const { app, service } = setup(true);
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: ' ADMIN@EXAMPLE.TEST ', password: ' password ' })
      .expect(200);
    expect(service.login).toHaveBeenCalledWith(
      'admin@example.test',
      ' password ',
    );
    expect(response.body).toEqual({
      data: {
        user,
        accessToken: 'access-jwt',
        expiresIn: 900,
        message: 'Berhasil masuk.',
      },
    });
    expect(response.headers['set-cookie']![0]).toMatch(/HttpOnly/);
    expect(response.headers['set-cookie']![0]).toMatch(/Secure/);
    expect(response.headers['set-cookie']![0]).toMatch(/SameSite=Lax/);
    expect(response.headers['set-cookie']![0]).toMatch(/Path=\/api\/v1\/auth/);
    expect(response.headers['set-cookie']![0]).not.toMatch(/Domain=/);
    expect(response.headers['cache-control']).toBe('no-store');
  });
  it('omits Secure for local development and grants credentialed CORS only to the configured origin', async () => {
    const { app } = setup();
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: user.email, password: 'password' })
      .expect(200);
    expect(response.headers['set-cookie']![0]).not.toMatch(/Secure/);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
    expect(response.headers['access-control-allow-origin']).toBe(
      environment.CLIENT_ORIGIN,
    );
  });
  it('rejects missing CSRF headers and foreign origins', async () => {
    const { app, service } = setup();
    await request(app).post('/api/v1/auth/login').send({}).expect(403);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set({ ...csrf, Origin: 'https://other.example' })
      .expect(403);
    expect(service.login).not.toHaveBeenCalled();
    expect(service.refresh).not.toHaveBeenCalled();
  });

  it('enforces ADMIN_ORIGIN for auth CSRF while allowing CLIENT_ORIGIN CORS', async () => {
    const splitEnv = {
      NODE_ENV: 'production' as const,
      CLIENT_ORIGIN: 'https://usahagurame.example',
      ADMIN_ORIGIN: 'https://admin.usahagurame.example',
      TRUST_PROXY: 1,
    };
    const service = {
      recoveryAvailable: true,
      login: vi.fn().mockResolvedValue({
        user,
        accessToken: 'access-jwt',
        expiresIn: 900,
        refreshToken: 'r'.repeat(43),
        expiresAt: new Date(Date.now() + 604800000),
      }),
      refresh: vi.fn(),
      logout: vi.fn(),
      authenticate: vi.fn(),
      changePassword: vi.fn(),
      requestReset: vi.fn(),
      resetPassword: vi.fn(),
    } satisfies AuthService;
    const http = createAuthHttp(service, authConfig, splitEnv);
    const splitApp = createApp(splitEnv, http.router);

    await request(splitApp)
      .post('/api/v1/auth/login')
      .set({
        'X-CSRF-Protection': '1',
        Origin: 'https://usahagurame.example',
      })
      .send({ email: user.email, password: 'password' })
      .expect(403);

    await request(splitApp)
      .post('/api/v1/auth/login')
      .set({
        'X-CSRF-Protection': '1',
        Origin: 'https://admin.usahagurame.example',
      })
      .send({ email: user.email, password: 'password' })
      .expect(200);
  });
  it('returns field errors before accessing the authentication service', async () => {
    const { app, service } = setup();
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({ email: 'bad', password: '', extra: true })
      .expect(400);
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: 'body.email',
          message: 'Masukkan alamat email yang valid.',
        }),
        expect.objectContaining({ path: 'body.password' }),
        expect.objectContaining({ path: 'body.extra' }),
      ]),
    );
    expect(service.login).not.toHaveBeenCalled();
  });
  it('throttles login requests using the configured budget', async () => {
    const { app } = setup(false, 1);
    await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({})
      .expect(400);
    const response = await request(app)
      .post('/api/v1/auth/login')
      .set(csrf)
      .send({})
      .expect(429);
    expect(response.body.error.code).toBe('RATE_LIMITED');
    expect(response.headers['retry-after']).toBeDefined();
  });
  it('allows logout after the refresh budget is exhausted', async () => {
    const { app, service } = setup(false, 100, true, 1);
    await request(app).post('/api/v1/auth/refresh').set(csrf).expect(401);
    await request(app).post('/api/v1/auth/refresh').set(csrf).expect(429);
    const response = await request(app)
      .post('/api/v1/auth/logout')
      .set(csrf)
      .expect(200);
    expect(service.logout).toHaveBeenCalledOnce();
    expect(response.headers['set-cookie']![0]).toContain(
      'Expires=Thu, 01 Jan 1970',
    );
  });

  it('requires Bearer authentication and never accepts a refresh cookie as access', async () => {
    const { app, service } = setup();
    await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `admin_refresh=${'r'.repeat(43)}`)
      .expect(401);
    const result = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer valid-token')
      .expect(200);
    expect(result.body).toEqual({ data: { user } });
    expect(service.authenticate).toHaveBeenCalledWith('valid-token');
  });
  it('clears invalid refresh cookies and makes logout repeatable', async () => {
    const { app, service } = setup();
    service.refresh.mockRejectedValue(
      new HttpError(401, 'UNAUTHENTICATED', 'Silakan masuk kembali.'),
    );
    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set(csrf)
      .set('Cookie', `admin_refresh=${'r'.repeat(43)}`)
      .expect(401);
    expect(response.headers['set-cookie']![0]).toMatch(
      /Expires=Thu, 01 Jan 1970/,
    );
    await request(app).post('/api/v1/auth/logout').set(csrf).expect(200);
    await request(app).post('/api/v1/auth/logout').set(csrf).expect(200);
  });
  it('acknowledges recovery uniformly, even when delivery fails', async () => {
    const { app, service, http } = setup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const first = await request(app)
        .post('/api/v1/auth/forgot-password')
        .set(csrf)
        .send({ email: 'unknown@example.test' })
        .expect(202);
      service.requestReset.mockRejectedValue(new Error('private SMTP details'));
      const second = await request(app)
        .post('/api/v1/auth/forgot-password')
        .set(csrf)
        .send({ email: user.email })
        .expect(202);
      await http.drain();
      expect(second.body).toEqual(first.body);
      expect(log).toHaveBeenCalledWith(
        expect.not.stringContaining('private SMTP details'),
      );
    } finally {
      log.mockRestore();
    }
  });
  it('changes passwords only with authentication and clears the current cookie', async () => {
    const { app, service } = setup();
    const body = {
      currentPassword: 'old password',
      newPassword: 'a much longer password',
      confirmPassword: 'a much longer password',
    };
    await request(app)
      .post('/api/v1/auth/change-password')
      .set(csrf)
      .send(body)
      .expect(401);
    const response = await request(app)
      .post('/api/v1/auth/change-password')
      .set(csrf)
      .set('Authorization', 'Bearer token')
      .send(body)
      .expect(200);
    expect(service.changePassword).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id }),
      body.currentPassword,
      body.newPassword,
    );
    expect(response.headers['set-cookie']![0]).toMatch(
      /Expires=Thu, 01 Jan 1970/,
    );
  });
});
