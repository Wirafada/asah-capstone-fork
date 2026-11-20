import express from 'express';
import Joi from 'joi';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/middleware/error-handler.js';
import { validate } from '../src/validation/validate.js';

function validationApp() {
  const app = express();
  app.use(express.json());
  app.post(
    '/items/:id',
    validate({
      params: Joi.object({ id: Joi.number().integer().positive().required() }),
      query: Joi.object({ limit: Joi.number().integer().min(1).default(10) }),
      body: Joi.object({ name: Joi.string().trim().min(1).required() }),
    }),
    (req, res) => {
      res.json({ validated: res.locals.validated, originalQuery: req.query });
    },
  );
  app.use(errorHandler('test'));
  return app;
}

describe('request validation', () => {
  it('converts params, query, and body without modifying the Express query getter', async () => {
    const response = await request(validationApp())
      .post('/items/12?limit=2')
      .send({ name: '  Example  ' })
      .expect(200);
    expect(response.body).toEqual({
      validated: {
        params: { id: 12 },
        query: { limit: 2 },
        body: { name: 'Example' },
      },
      originalQuery: { limit: '2' },
    });
  });

  it('applies schema defaults', async () => {
    const response = await request(validationApp())
      .post('/items/12')
      .send({ name: 'Example' })
      .expect(200);
    expect(response.body.validated.query).toEqual({ limit: 10 });
  });

  it('reports errors across all configured request parts', async () => {
    const response = await request(validationApp())
      .post('/items/nope?limit=0')
      .send({ name: '' })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.name' }),
        expect.objectContaining({ path: 'query.limit' }),
        expect.objectContaining({ path: 'params.id' }),
      ]),
    );
  });

  it('rejects unknown input fields by default', async () => {
    const response = await request(validationApp())
      .post('/items/12')
      .send({ name: 'Example', unexpected: true })
      .expect(400);
    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'body.unexpected' }),
      ]),
    );
  });
});

describe('unexpected errors', () => {
  it('handles async failures without exposing internal messages or stacks in production', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const app = express();
      app.get('/failure', async () => {
        throw new Error('private database connection details');
      });
      app.use(errorHandler('production'));
      const response = await request(app).get('/failure').expect(500);
      expect(response.body).toEqual({
        error: {
          code: 'INTERNAL_ERROR',
          message:
            'Layanan sedang mengalami gangguan. Silakan coba lagi nanti.',
        },
      });
      expect(log).toHaveBeenCalledOnce();
      const diagnostic = log.mock.calls[0]![1];
      expect(diagnostic).toMatchObject({
        method: 'GET',
        operation: '/failure',
        errorType: 'Error',
      });
      expect(JSON.stringify(diagnostic)).not.toContain(
        'private database connection details',
      );
      expect(diagnostic.requestId).toEqual(expect.any(String));
      expect(diagnostic.stack.length).toBeGreaterThan(0);
    } finally {
      log.mockRestore();
    }
  });
});
