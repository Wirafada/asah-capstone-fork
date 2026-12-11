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

function setup(
  authenticated = true,
  role: 'admin' | 'customer' = 'admin',
  dsApiKey?: string,
) {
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
        `${UTF8_BOM}id_transaksi,tanggal_transaksi,waktu_dicatat,nama_pembeli,berat_kg,jumlah_ekor,harga_per_kg_rp,total_rp,metode_pengambilan,status,alasan_pembatalan,waktu_dibatalkan,catatan,sumber_data\r\n`,
        'TRX0001,2026-11-24,2026-11-24T10:30:00+07:00,Budi,3.10,7,45000,139500,cod,selesai,,,,sistem\r\n',
      ),
    })),
    exportHarvestsCsv: vi.fn().mockImplementation(async () => ({
      filename: 'panen-2026-11-24.csv',
      chunks: toChunks(
        `${UTF8_BOM}id_panen,tanggal_panen,kolam,jumlah_ekor,berat_kg,catatan,sumber_data\r\n`,
        'PN001,2026-11-24,Kolam Budidaya 1,100,36.50,,sistem\r\n',
      ),
    })),
    exportInventoryMovementsCsv: vi.fn().mockImplementation(async () => ({
      filename: 'mutasi-stok-2026-11-24.csv',
      chunks: toChunks(
        `${UTF8_BOM}id_mutasi,waktu,jenis,perubahan_kg,perubahan_ekor,saldo_kg,saldo_ekor,id_referensi,keterangan,admin,sumber_data\r\n`,
        'MS0001,2026-11-24T10:30:00+07:00,terjual,-3.10,-7,23.80,66,TRX0001,,Pemilik,sistem\r\n',
      ),
    })),
  };

  const router = createExportHttp(
    exportService,
    createAdminAuthMiddleware(authService, environment.CLIENT_ORIGIN, dsApiKey),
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
  it('requires authentication and admin role, and supports DS_API_KEY', async () => {
    const unauth = setup(false);
    await request(unauth.app)
      .get('/api/v1/admin/exports/transactions.csv')
      .expect(401);

    const customer = setup(true, 'customer');
    await request(customer.app)
      .get('/api/v1/admin/exports/harvests.csv')
      .set(authHeader)
      .expect(403);

    const dsKey = 'ds-export-key-123456';
    const dsEnabled = setup(false, 'admin', dsKey);
    const dsRes = await request(dsEnabled.app)
      .get('/api/v1/admin/exports/transactions.csv?sumber_data=sistem')
      .set('X-API-Key', dsKey)
      .expect(200);
    expect(dsRes.text).toContain('sumber_data');
  });

  it('streams transactions.csv with headers and passes all filters', async () => {
    const { app, exportService } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/exports/transactions.csv?tanggal_mulai=2026-11-18&tanggal_akhir=2026-11-24&metode_pengambilan=cod&status=selesai&sumber_data=sistem',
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
    expect(res.text).toContain('TRX0001,2026-11-24');
    expect(exportService.exportTransactionsCsv).toHaveBeenCalledWith({
      tanggal_mulai: '2026-11-18',
      tanggal_akhir: '2026-11-24',
      metode_pengambilan: 'cod',
      status: 'selesai',
      sumber_data: 'sistem',
    });
  });

  it('streams harvests.csv and inventory-movements.csv with validated filters', async () => {
    const { app, exportService } = setup();
    await request(app)
      .get(
        '/api/v1/admin/exports/harvests.csv?tanggal_mulai=2026-11-01&tanggal_akhir=2026-11-24&kolam=Kolam%20Budidaya%201',
      )
      .set(authHeader)
      .expect(200);

    expect(exportService.exportHarvestsCsv).toHaveBeenCalledWith({
      tanggal_mulai: '2026-11-01',
      tanggal_akhir: '2026-11-24',
      kolam: 'Kolam Budidaya 1',
    });

    await request(app)
      .get(
        '/api/v1/admin/exports/inventory-movements.csv?jenis=kematian&tanggal_mulai=2026-11-20&tanggal_akhir=2026-11-24',
      )
      .set(authHeader)
      .expect(200);

    expect(exportService.exportInventoryMovementsCsv).toHaveBeenCalledWith({
      jenis: 'kematian',
      tanggal_mulai: '2026-11-20',
      tanggal_akhir: '2026-11-24',
    });
  });

  it('rejects invalid filter queries on export endpoints', async () => {
    const { app } = setup();
    const res = await request(app)
      .get(
        '/api/v1/admin/exports/transactions.csv?tanggal_mulai=2026-11-25&tanggal_akhir=2026-11-24',
      )
      .set(authHeader)
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns JSON 500 if initial chunk fails before headers are sent', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { app, exportService } = setup();
      vi.mocked(exportService.exportTransactionsCsv).mockResolvedValueOnce({
        filename: 'transaksi-fail.csv',
        chunks: {
          [Symbol.asyncIterator]() {
            return {
              next() {
                return Promise.reject(new Error('database cursor failed'));
              },
            };
          },
        },
      });
      const res = await request(app)
        .get('/api/v1/admin/exports/transactions.csv')
        .set(authHeader)
        .expect(500);
      expect(res.headers['content-type']).toMatch(/application\/json/);
      expect(res.body.error.code).toBe('INTERNAL_ERROR');
    } finally {
      log.mockRestore();
    }
  });
});
