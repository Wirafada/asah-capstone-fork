import type { Pool } from 'pg';
import { HttpError } from '../middleware/error-handler.js';
import {
  HarvestRepository,
  type HarvestRecord,
} from '../repositories/harvest.repository.js';
import {
  InventoryRepository,
  type InventoryMovement,
} from '../repositories/inventory.repository.js';
import { ProductRepository } from '../repositories/product.repository.js';
import {
  TransactionRepository,
  type TransactionRecord,
} from '../repositories/transaction.repository.js';
import {
  formatJakartaIsoTimestamp,
  getTodayJakartaYmd,
} from '../validation/common.js';
import type {
  ExportHarvestsQuery,
  ExportMovementsQuery,
  ExportTransactionsQuery,
} from '../validation/dashboard.js';
import { serializeCsvRow, UTF8_BOM, type CsvRowCell } from './csv.js';

export interface CsvExportStream {
  filename: string;
  chunks: AsyncIterable<string>;
}

export interface ExportService {
  exportTransactionsCsv(
    query: ExportTransactionsQuery,
    batchSize?: number,
  ): Promise<CsvExportStream>;
  exportHarvestsCsv(
    query: ExportHarvestsQuery,
    batchSize?: number,
  ): Promise<CsvExportStream>;
  exportInventoryMovementsCsv(
    query: ExportMovementsQuery,
    batchSize?: number,
  ): Promise<CsvExportStream>;
}

function buildFilename(
  prefix: string,
  tanggalMulai?: string,
  tanggalAkhir?: string,
): string {
  if (tanggalMulai && tanggalAkhir) {
    return tanggalMulai === tanggalAkhir
      ? `${prefix}-${tanggalMulai}.csv`
      : `${prefix}-${tanggalMulai}-sd-${tanggalAkhir}.csv`;
  }
  if (tanggalMulai) return `${prefix}-mulai-${tanggalMulai}.csv`;
  if (tanggalAkhir) return `${prefix}-sampai-${tanggalAkhir}.csv`;
  return `${prefix}-${getTodayJakartaYmd()}.csv`;
}

async function* createCsvChunkStream<Row>(
  headers: string[],
  batches: AsyncIterable<Row[]>,
  mapRow: (row: Row) => CsvRowCell[],
): AsyncGenerator<string, void, void> {
  const headerLine = `${UTF8_BOM}${serializeCsvRow(headers)}\r\n`;
  const batchIterator = batches[Symbol.asyncIterator]();
  try {
    // Pull the first DB batch before yielding so initial query/connection errors fail before HTTP 200 headers are flushed.
    const firstBatch = await batchIterator.next();
    if (firstBatch.done) {
      yield headerLine;
      return;
    }

    const firstLines =
      firstBatch.value.length > 0
        ? `${firstBatch.value.map((row) => serializeCsvRow(mapRow(row))).join('\r\n')}\r\n`
        : '';
    yield `${headerLine}${firstLines}`;

    while (true) {
      const nextBatch = await batchIterator.next();
      if (nextBatch.done) break;
      if (nextBatch.value.length === 0) continue;
      const lines = nextBatch.value.map((row) => serializeCsvRow(mapRow(row)));
      yield `${lines.join('\r\n')}\r\n`;
    }
  } finally {
    await batchIterator.return?.().catch(() => undefined);
  }
}

export function createExportService(pool: Pool): ExportService {
  return {
    async exportTransactionsCsv(query, batchSize) {
      const repo = new TransactionRepository(pool);
      const headers = [
        'id_transaksi',
        'tanggal_transaksi',
        'waktu_dicatat',
        'nama_pembeli',
        'berat_kg',
        'jumlah_ekor',
        'harga_per_kg_rp',
        'total_rp',
        'metode_pengambilan',
        'status',
        'alasan_pembatalan',
        'waktu_dibatalkan',
        'catatan',
        'sumber_data',
      ];

      const mapRow = (tx: TransactionRecord): CsvRowCell[] => [
        { value: tx.id_transaksi, sanitizeFormula: false },
        { value: tx.tanggal_transaksi, sanitizeFormula: false },
        {
          value: formatJakartaIsoTimestamp(tx.waktu_dicatat) ?? '',
          sanitizeFormula: false,
        },
        tx.nama_pembeli,
        tx.berat_kg.toFixed(2),
        tx.jumlah_ekor,
        tx.harga_per_kg_rp,
        tx.total_rp,
        tx.metode_pengambilan,
        tx.status,
        tx.alasan_pembatalan ?? '',
        {
          value: formatJakartaIsoTimestamp(tx.waktu_dibatalkan) ?? '',
          sanitizeFormula: false,
        },
        tx.catatan,
        tx.sumber_data,
      ];

      return {
        filename: buildFilename(
          'transaksi',
          query.tanggal_mulai,
          query.tanggal_akhir,
        ),
        chunks: createCsvChunkStream(
          headers,
          repo.streamForExport(query, batchSize),
          mapRow,
        ),
      };
    },

    async exportHarvestsCsv(query, batchSize) {
      const repo = new HarvestRepository(pool);
      const headers = [
        'id_panen',
        'tanggal_panen',
        'kolam',
        'jumlah_ekor',
        'berat_kg',
        'catatan',
        'sumber_data',
      ];

      const mapRow = (harvest: HarvestRecord): CsvRowCell[] => [
        { value: harvest.id_panen, sanitizeFormula: false },
        { value: harvest.tanggal_panen, sanitizeFormula: false },
        harvest.kolam,
        harvest.jumlah_ekor,
        harvest.berat_kg.toFixed(2),
        harvest.catatan,
        harvest.sumber_data,
      ];

      return {
        filename: buildFilename(
          'panen',
          query.tanggal_mulai,
          query.tanggal_akhir,
        ),
        chunks: createCsvChunkStream(
          headers,
          repo.streamForExport(query, batchSize),
          mapRow,
        ),
      };
    },

    async exportInventoryMovementsCsv(query, batchSize) {
      const productRepo = new ProductRepository(pool);
      const product = await productRepo.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Produk belum tersedia. Jalankan seeder produk terlebih dahulu.',
        );
      }

      const inventoryRepo = new InventoryRepository(pool);
      const headers = [
        'id_mutasi',
        'waktu',
        'jenis',
        'perubahan_kg',
        'perubahan_ekor',
        'saldo_kg',
        'saldo_ekor',
        'id_referensi',
        'keterangan',
        'admin',
        'sumber_data',
      ];

      const mapRow = (movement: InventoryMovement): CsvRowCell[] => [
        { value: movement.id_mutasi, sanitizeFormula: false },
        {
          value: formatJakartaIsoTimestamp(movement.waktu) ?? '',
          sanitizeFormula: false,
        },
        movement.jenis,
        { value: movement.perubahan_kg.toFixed(2), sanitizeFormula: false },
        movement.perubahan_ekor,
        movement.saldo_kg.toFixed(2),
        movement.saldo_ekor,
        movement.id_referensi ?? '',
        movement.keterangan,
        movement.admin,
        movement.sumber_data,
      ];

      return {
        filename: buildFilename(
          'mutasi-stok',
          query.tanggal_mulai,
          query.tanggal_akhir,
        ),
        chunks: createCsvChunkStream(
          headers,
          inventoryRepo.streamForExport(product.id, query, batchSize),
          mapRow,
        ),
      };
    },
  };
}
