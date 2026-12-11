import express from 'express';
import Joi from 'joi';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/middleware/error-handler.js';
import { assertUnpaginatedLimit } from '../src/repositories/repository-utils.js';
import {
  parseCsvRecords,
  sanitizeCsvText,
  UTF8_BOM,
} from '../src/services/csv.js';
import { loadProductSeedFromCsv } from '../src/services/seed-product.js';
import {
  formatJakartaIsoTimestamp,
  MAX_UNPAGINATED_ROWS,
} from '../src/validation/common.js';
import { updateProductSchema } from '../src/validation/product.js';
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

describe('CSV parsing and formula neutralization', () => {
  it('parses RFC 4180 CSV with UTF-8 BOM and escaped quotes', () => {
    const csv = `${UTF8_BOM}id,catatan\r\n1,"Halo, ""dunia"""\r\n`;
    expect(parseCsvRecords(csv)).toEqual([
      { id: '1', catatan: 'Halo, "dunia"' },
    ]);
  });

  it('rejects unclosed quotes, mid-field quotes, duplicate headers, and column mismatches', () => {
    expect(() => parseCsvRecords('a,b\n"unclosed,2\n')).toThrow();
    expect(() => parseCsvRecords('a,b\nfoo"bar,2\n')).toThrow();
    expect(() => parseCsvRecords('a,a\n1,2\n')).toThrow();
    expect(() => parseCsvRecords('a,b\n1\n')).toThrow();
  });

  it('neutralizes formula prefixes including vertical/form-feed whitespace', () => {
    expect(sanitizeCsvText('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(sanitizeCsvText('\v=1+1')).toBe("'\v=1+1");
    expect(sanitizeCsvText('PN001')).toBe('PN001');
  });

  it('formats Jakarta +07:00 ISO timestamps and loads produk_toko.csv for seeding', async () => {
    expect(formatJakartaIsoTimestamp('2026-12-11T03:00:00.000Z')).toBe(
      '2026-12-11T10:00:00+07:00',
    );
    expect(formatJakartaIsoTimestamp(null)).toBeNull();

    const seed = await loadProductSeedFromCsv();
    expect(seed).toMatchObject({
      slug: 'gurame-segar',
      nama_produk: 'Ikan Gurame Segar',
      harga_per_kg_rp: 47500,
      rata_ikan_per_kg: '3.90',
      minimal_pemesanan_kg: '1.00',
      batas_stok_menipis_kg: '10.00',
      nomor_whatsapp: '6281234567890',
      sumber_data: 'sintetis',
      tanggal_update: '2026-12-23',
    });
  });

  it('enforces unpaginated row ceiling and HTTPS url_foto in production', () => {
    expect(() =>
      assertUnpaginatedLimit(true, MAX_UNPAGINATED_ROWS),
    ).not.toThrow();
    expect(() =>
      assertUnpaginatedLimit(true, MAX_UNPAGINATED_ROWS + 1),
    ).toThrow(/TOO_MANY_ROWS|2000/);

    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const base = {
        nama_produk: 'Ikan Gurame Segar',
        deskripsi: 'Segar',
        harga_per_kg_rp: 47500,
        rata_ikan_per_kg: 3.9,
        minimal_pemesanan_kg: 1,
        batas_stok_menipis_kg: 10,
        nomor_whatsapp: '6281234567890',
        alamat: 'Jombang',
        jam_operasional: '07.00-17.00',
      };
      expect(
        updateProductSchema.validate({
          ...base,
          url_foto: 'http://example.com/gurame.jpg',
        }).error,
      ).toBeDefined();
      expect(
        updateProductSchema.validate({
          ...base,
          url_foto: 'https://example.com/gurame.jpg',
        }).error,
      ).toBeUndefined();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
