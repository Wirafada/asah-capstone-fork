import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp({
  NODE_ENV: 'test',
  CLIENT_ORIGIN: 'http://localhost:5173',
});

describe('HTTP application', () => {
  it('returns the API health contract', async () => {
    const response = await request(app).get('/api/v1/health').expect(200);
    expect(response.headers['content-type']).toMatch(/json/);
    expect(response.body).toEqual({ data: { status: 'ok' } });
  });

  it('returns a JSON 404', async () => {
    const response = await request(app).get('/missing').expect(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Sumber daya yang diminta tidak ditemukan.',
      },
    });
  });

  it('returns a JSON error for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{broken')
      .expect(400);
    expect(response.body).toEqual({
      error: {
        code: 'INVALID_JSON',
        message: 'Data permintaan harus menggunakan format JSON yang valid.',
      },
    });
  });

  it('limits JSON request size', async () => {
    const response = await request(app)
      .post('/api/v1/health')
      .send({ value: 'x'.repeat(1024 * 1024) })
      .expect(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('allows the configured frontend origin and preflight', async () => {
    const response = await request(app)
      .options('/api/v1/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
  });

  it('does not grant a different origin access', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://other.example');
    expect(response.headers['access-control-allow-origin']).not.toBe(
      'https://other.example',
    );
  });
});
