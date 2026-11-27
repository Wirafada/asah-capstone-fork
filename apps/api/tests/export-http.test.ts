import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createAdminAuthMiddleware } from '../src/middleware/admin-auth.js';
import { HttpError } from '../src/middleware/error-handler.js';
import { createExportHttp } from '../src/routes/export.js';
import type { AuthService } from '../src/services/auth.service.js';
import { buildCsvDocument, UTF8_BOM } from '../src/services/csv.js';
import type { ExportService } from '../src/services/export.service.js';

const environment = {
  NODE_ENV: 'test' as const,
  CLIENT_ORIGIN: 'http://localhost:5173',
};

const authHeader = { Authorization: 'Bearer valid-token' };

async function* toChunks(...parts: string[]) {
  for (const part of parts) {
    yield part;
  }
}

function setup(authenticated = true, role: 'admin' | 'customer' = 'admin') {
  const authService: Pick<AuthService, 'authenticate'> = {
    authenticate: authenticated
      ? vi.fn().mockResolvedValue({
          user: {
            id: 'admin-1',
            name: 'Fathir',
            email: 'admin@example.test',
            role,
          },
          userId: 'admin-1',
          sessionId: 'session-1',
        })
      : vi
          .fn()
          .mockRejectedValue(
            new HttpError(401, 'UNAUTHENTICATED', 'Sesi tidak valid.'),
          ),
  };

  const exportService: ExportService = {
    exportTransactionsCsv: vi.fn().mockImplementation(async () => ({
      filename: 'transaksi-2026-11-18-sd-2026-11-24.csv',
      chunks: toChunks(
        `${UTF8_BOM}Tanggal Transaksi,Total Kas Masuk (Rp)\r\n`,
        '2026-11-24,139500\r\n',
      ),
    })),
    exportHarvestsCsv: vi.fn().mockImplementation(async () => ({
      filename: 'panen-2026-11-24.csv',
      chunks: toChunks(
        `${UTF8_BOM}Tanggal Panen,Berat (kg)\r\n`,
        '2026-11-24,36.50\r\n',
      ),
    })),
    exportInventoryMovementsCsv: vi.fn().mockImplementation(async () => ({
      filename: 'mutasi-stok-2026-11-24.csv',
      chunks: toChunks(
        `${UTF8_BOM}Waktu (WIB),Perubahan Berat (kg)\r\n`,
        '2026-11-24 10:30:00,-3.10\r\n',
      ),
    })),
  };

  const router = createExportHttp(
    exportService,
    createAdminAuthMiddleware(authService, environment.CLIENT_ORIGIN),
  );
  const app = createApp(
    environment,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    router,
  );

  return { app, exportService };
}

describe('CSV Serialization & Formula Injection Protection', () => {
  it('prepends UTF-8 BOM, quotes RFC 4180 fields, and escapes spreadsheet formulas on text cells', () => {
    const csv = buildCsvDocument(
      ['Nama', 'Angka', 'Delta', 'Catatan'],
      [
        [
          '=HYPERLINK("http://evil")',
          45000,
          { value: '-3.10', sanitizeFormula: false },
          '+1+1, "uji"\nbaris2',
        ],
        ['-admin', 0, -7, '@SUM(A1:A2)'],
        [' \t=CMD()', 10, 0, '\r123'],
        ['\n=EVIL()', 1, 2, 'ok'],
      ],
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Nama,Angka,Delta,Catatan');
    expect(lines[1]).toBe(
      `"'=HYPERLINK(""http://evil"")",45000,-3.10,"'+1+1, ""uji""\nbaris2"`,
    );
    expect(lines[2]).toBe(`'-admin,0,-7,'@SUM(A1:A2)`);
    expect(lines[3]).toBe(`' \t=CMD(),10,0,"'\r123"`);
    expect(lines[4]).toBe(`"'\n=EVIL()",1,2,ok`);
  });
});

describe('CSV Exports HTTP API', () => {
  it('requires authentication and admin role', async () => {
    const unauth = setup(false);
    await request(unauth.app)
      .get('/api/v1/admin/exports/transactions.csv')
      .expect(401);

    const customer = setup(true, 'customer');
    await request(customer.app)
      .get('/api/v1/admin/exports/harvests.csv')
      .set(authHeader)
      .expect(403);
  });

  it('streams transactions.csv with headers and passes all filters', async () => {
    const { app, exportService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/exports/transactions.csv?dateFrom=2026-11-18&dateTo=2026-11-24&pickupMethod=cod&status=completed',
      )
      .set(authHeader)
      .expect(200);

    expect(res.headers['content-type']).toMatch(/text\/csv; charset=utf-8/i);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="transaksi-2026-11-18-sd-2026-11-24.csv"',
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text.startsWith(UTF8_BOM)).toBe(true);
    expect(res.text).toContain('2026-11-24,139500');
    expect(exportService.exportTransactionsCsv).toHaveBeenCalledWith({
      dateFrom: '2026-11-18',
      dateTo: '2026-11-24',
      pickupMethod: 'cod',
      status: 'completed',
    });
  });

  it('streams harvests.csv and inventory-movements.csv with validated filters', async () => {
    const { app, exportService } = setup();
    await request(app)
      .get(
        '/api/v1/admin/exports/harvests.csv?dateFrom=2026-11-01&dateTo=2026-11-24&pondLocation=Kolam%20A1',
      )
      .set(authHeader)
      .expect(200);

    expect(exportService.exportHarvestsCsv).toHaveBeenCalledWith({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-24',
      pondLocation: 'Kolam A1',
    });

    await request(app)
      .get(
        '/api/v1/admin/exports/inventory-movements.csv?reason=mortality&dateFrom=2026-11-20&dateTo=2026-11-24',
      )
      .set(authHeader)
      .expect(200);

    expect(exportService.exportInventoryMovementsCsv).toHaveBeenCalledWith({
      reason: 'mortality',
      dateFrom: '2026-11-20',
      dateTo: '2026-11-24',
    });
  });

  it('rejects invalid filter queries on export endpoints', async () => {
    const { app } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/exports/transactions.csv?dateFrom=2026-11-25&dateTo=2026-11-24',
      )
      .set(authHeader)
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
