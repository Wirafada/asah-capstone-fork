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
import { getTodayJakartaYmd } from '../validation/common.js';
import type {
  ExportHarvestsQuery,
  ExportMovementsQuery,
  ExportTransactionsQuery,
} from '../validation/dashboard.js';
import type { InventoryReason } from '../validation/inventory.js';
import type {
  PickupMethod,
  TransactionStatus,
} from '../validation/transaction.js';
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

const PICKUP_LABELS: Record<PickupMethod, string> = {
  pickup_at_store: 'Ambil di Toko',
  cod: 'COD',
  deliver: 'Diantar',
};

const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  completed: 'Selesai',
  voided: 'Dibatalkan',
};

const INVENTORY_REASON_LABELS: Record<InventoryReason, string> = {
  restock: 'Masuk',
  sale: 'Terjual',
  mortality: 'Kematian',
  correction: 'Koreksi',
  void_reversal: 'Batal Transaksi',
};

const JAKARTA_TIMESTAMP_FORMATTER = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function formatJakartaDateTime(isoString: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return JAKARTA_TIMESTAMP_FORMATTER.format(date);
}

function buildFilename(
  prefix: string,
  dateFrom?: string,
  dateTo?: string,
): string {
  if (dateFrom && dateTo) {
    return dateFrom === dateTo
      ? `${prefix}-${dateFrom}.csv`
      : `${prefix}-${dateFrom}-sd-${dateTo}.csv`;
  }
  if (dateFrom) return `${prefix}-mulai-${dateFrom}.csv`;
  if (dateTo) return `${prefix}-sampai-${dateTo}.csv`;
  return `${prefix}-${getTodayJakartaYmd()}.csv`;
}

async function* createCsvChunkStream<Row>(
  headers: string[],
  batches: AsyncIterable<Row[]>,
  mapRow: (row: Row) => CsvRowCell[],
): AsyncGenerator<string, void, void> {
  yield `${UTF8_BOM}${serializeCsvRow(headers)}\r\n`;
  for await (const batch of batches) {
    if (batch.length === 0) continue;
    const lines = batch.map((row) => serializeCsvRow(mapRow(row)));
    yield `${lines.join('\r\n')}\r\n`;
  }
}

export function createExportService(pool: Pool): ExportService {
  return {
    async exportTransactionsCsv(query, batchSize) {
      const repo = new TransactionRepository(pool);
      const headers = [
        'Tanggal Transaksi',
        'Waktu Catat (WIB)',
        'Status',
        'Pembeli',
        'Jumlah Ikan (ekor)',
        'Berat (kg)',
        'Harga per Kg (Rp)',
        'Total Kas Masuk (Rp)',
        'Metode Pengambilan',
        'Catatan',
        'Alasan Batal',
        'Waktu Batal (WIB)',
        'Dibatalkan Oleh',
        'Dicatat Oleh',
      ];

      const mapRow = (tx: TransactionRecord): CsvRowCell[] => [
        { value: tx.transactionDate, sanitizeFormula: false },
        { value: formatJakartaDateTime(tx.createdAt), sanitizeFormula: false },
        TRANSACTION_STATUS_LABELS[tx.status],
        tx.buyerName,
        tx.fishCount,
        tx.weightKg.toFixed(2),
        tx.pricePerKgIdr,
        tx.cashInflowIdr,
        PICKUP_LABELS[tx.pickupMethod],
        tx.notes,
        tx.voidReason ?? '',
        { value: formatJakartaDateTime(tx.voidedAt), sanitizeFormula: false },
        tx.voidedByName ?? '',
        tx.createdByName,
      ];

      return {
        filename: buildFilename('transaksi', query.dateFrom, query.dateTo),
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
        'Tanggal Panen',
        'Lokasi Kolam',
        'Jumlah Ikan (ekor)',
        'Berat (kg)',
        'Rata-rata (ekor/kg)',
        'Catatan',
        'Dicatat Oleh',
        'Diperbarui Oleh',
        'Waktu Catat (WIB)',
      ];

      const mapRow = (harvest: HarvestRecord): CsvRowCell[] => [
        { value: harvest.harvestDate, sanitizeFormula: false },
        harvest.pondLocation,
        harvest.fishCount,
        harvest.weightKg.toFixed(2),
        harvest.weightKg > 0
          ? Number((harvest.fishCount / harvest.weightKg).toFixed(2))
          : 0,
        harvest.notes,
        harvest.createdByName,
        harvest.updatedByName,
        {
          value: formatJakartaDateTime(harvest.createdAt),
          sanitizeFormula: false,
        },
      ];

      return {
        filename: buildFilename('panen', query.dateFrom, query.dateTo),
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
        'Waktu (WIB)',
        'Jenis Mutasi',
        'Perubahan Berat (kg)',
        'Perubahan Ikan (ekor)',
        'Saldo Berat (kg)',
        'Saldo Ikan (ekor)',
        'Catatan / Referensi',
        'ID Transaksi',
        'Admin',
      ];

      const mapRow = (movement: InventoryMovement): CsvRowCell[] => [
        {
          value: formatJakartaDateTime(movement.createdAt),
          sanitizeFormula: false,
        },
        INVENTORY_REASON_LABELS[movement.reason],
        { value: movement.deltaWeightKg.toFixed(2), sanitizeFormula: false },
        movement.deltaFishCount,
        movement.balanceWeightKg.toFixed(2),
        movement.balanceFishCount,
        movement.notes,
        { value: movement.transactionId ?? '', sanitizeFormula: false },
        movement.createdByName,
      ];

      return {
        filename: buildFilename('mutasi-stok', query.dateFrom, query.dateTo),
        chunks: createCsvChunkStream(
          headers,
          inventoryRepo.streamForExport(product.id, query, batchSize),
          mapRow,
        ),
      };
    },
  };
}
