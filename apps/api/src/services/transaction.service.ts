import type { Pool } from 'pg';
import { transaction } from '../db/pool.js';
import { HttpError, type ErrorDetail } from '../middleware/error-handler.js';
import {
  InventoryRepository,
  type InventoryMovement,
} from '../repositories/inventory.repository.js';
import {
  ProductRepository,
  type AdminProduct,
} from '../repositories/product.repository.js';
import {
  TransactionRepository,
  type TransactionPagination,
  type TransactionRecord,
  type TransactionSummary,
} from '../repositories/transaction.repository.js';
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  VoidTransactionInput,
} from '../validation/transaction.js';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;

export interface SaveTransactionResult {
  transaction: TransactionRecord;
  product: AdminProduct;
  movement: InventoryMovement;
  message: string;
}

export interface ListTransactionsResult {
  transactions: TransactionRecord[];
  summary: TransactionSummary;
  pagination: TransactionPagination;
}

export interface TransactionService {
  createTransaction(
    adminUserId: string,
    input: CreateTransactionInput,
  ): Promise<SaveTransactionResult>;
  listTransactions(
    query: ListTransactionsQuery,
  ): Promise<ListTransactionsResult>;
  voidTransaction(
    id: string,
    adminUserId: string,
    input: VoidTransactionInput,
  ): Promise<SaveTransactionResult>;
}

function toWeightHundredths(weightKg: number): number {
  return Math.round(weightKg * 100);
}

function formatIndonesianKg(weightKg: number): string {
  return weightKg.toLocaleString('id-ID', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function calculateCashInflowIdr(
  weightHundredths: number,
  pricePerKgIdr: number,
): number | null {
  const numerator = BigInt(weightHundredths) * BigInt(pricePerKgIdr);
  const rounded = (numerator + 50n) / 100n;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(rounded);
}

function buildSaleMovementNote(input: CreateTransactionInput): string {
  const buyer = input.buyerName.trim();
  const note = input.notes.trim();
  const parts = [buyer ? `Penjualan • ${buyer}` : 'Penjualan'];
  if (note) {
    parts.push(note);
  }
  return parts.join(' — ').slice(0, 500);
}

export function createTransactionService(pool: Pool): TransactionService {
  return {
    async createTransaction(adminUserId, input) {
      const saleWeightHundredths = toWeightHundredths(input.weightKg);
      const cashInflowIdr = calculateCashInflowIdr(
        saleWeightHundredths,
        input.pricePerKgIdr,
      );
      if (cashInflowIdr === null) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Total kas masuk melebihi batas maksimum sistem.',
        );
      }

      return transaction(pool, async (client) => {
        const productRepo = new ProductRepository(client);
        const product = await productRepo.findPrimaryAdminForUpdate();
        if (!product) {
          throw new HttpError(
            404,
            'PRODUCT_NOT_FOUND',
            'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
          );
        }

        const currentWeightHundredths = toWeightHundredths(
          product.availableWeightKg,
        );
        const nextWeightHundredths =
          currentWeightHundredths - saleWeightHundredths;
        const nextFishCount = product.availableFishCount - input.fishCount;

        if (nextWeightHundredths < 0 || nextFishCount < 0) {
          const details: ErrorDetail[] = [];
          if (nextWeightHundredths < 0) {
            details.push({
              path: 'body.weightKg',
              message: `Berat transaksi (${formatIndonesianKg(input.weightKg)} kg) melebihi stok siap jual (${formatIndonesianKg(product.availableWeightKg)} kg). Tambah atau koreksi stok terlebih dahulu.`,
            });
          }
          if (nextFishCount < 0) {
            details.push({
              path: 'body.fishCount',
              message: `Jumlah ikan (${input.fishCount} ekor) melebihi stok hidup (${product.availableFishCount} ekor).`,
            });
          }

          throw new HttpError(
            409,
            'INSUFFICIENT_INVENTORY',
            `Stok tidak mencukupi. Sisa stok saat ini: ${formatIndonesianKg(product.availableWeightKg)} kg (${product.availableFishCount} ekor).`,
            details,
            {
              availableWeightKg: product.availableWeightKg,
              availableFishCount: product.availableFishCount,
            },
          );
        }

        const txRepo = new TransactionRepository(client);
        const savedTx = await txRepo.create({
          productId: product.id,
          adminUserId,
          cashInflowIdr,
          input,
        });

        const inventoryRepo = new InventoryRepository(client);
        const savedStock = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          transactionId: savedTx.id,
          reason: 'sale',
          deltaWeightKg: -(saleWeightHundredths / 100),
          deltaFishCount: -input.fishCount,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: buildSaleMovementNote(input),
          createdBy: adminUserId,
        });

        return {
          transaction: savedTx,
          product: savedStock.product,
          movement: savedStock.movement,
          message: 'Transaksi penjualan berhasil disimpan.',
        };
      });
    },

    async listTransactions(query) {
      const txRepo = new TransactionRepository(pool);
      return txRepo.list(query);
    },

    async voidTransaction(id, adminUserId, input) {
      return transaction(pool, async (client) => {
        const txRepo = new TransactionRepository(client);
        const existing = await txRepo.findByIdForUpdate(id);
        if (!existing) {
          throw new HttpError(
            404,
            'TRANSACTION_NOT_FOUND',
            'Transaksi tidak ditemukan.',
          );
        }
        if (existing.status === 'voided') {
          throw new HttpError(
            409,
            'ALREADY_VOIDED',
            'Transaksi ini sudah dibatalkan sebelumnya.',
          );
        }

        const productRepo = new ProductRepository(client);
        const product = await productRepo.findByIdForUpdate(existing.productId);
        if (!product) {
          throw new HttpError(
            404,
            'PRODUCT_NOT_FOUND',
            'Konfigurasi produk belum ditemukan.',
          );
        }

        const restoreWeightHundredths = toWeightHundredths(existing.weightKg);
        const nextWeightHundredths =
          toWeightHundredths(product.availableWeightKg) +
          restoreWeightHundredths;
        const nextFishCount = product.availableFishCount + existing.fishCount;

        if (
          nextWeightHundredths > MAX_WEIGHT_HUNDREDTHS ||
          nextFishCount > MAX_FISH_COUNT
        ) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Stok hasil pemulihan transaksi melebihi batas maksimum sistem.',
          );
        }

        const trimmedVoidReason = input.voidReason.trim();
        if (!trimmedVoidReason) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Alasan pembatalan wajib diisi.',
          );
        }

        const voidedTx = await txRepo.markVoided({
          id: existing.id,
          voidReason: trimmedVoidReason,
          voidedBy: adminUserId,
        });
        if (!voidedTx) {
          throw new HttpError(
            409,
            'ALREADY_VOIDED',
            'Transaksi ini sudah dibatalkan sebelumnya.',
          );
        }

        const inventoryRepo = new InventoryRepository(client);
        const savedStock = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          transactionId: existing.id,
          reason: 'void_reversal',
          deltaWeightKg: restoreWeightHundredths / 100,
          deltaFishCount: existing.fishCount,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: trimmedVoidReason.slice(0, 500),
          createdBy: adminUserId,
        });

        return {
          transaction: voidedTx,
          product: savedStock.product,
          movement: savedStock.movement,
          message: 'Transaksi berhasil dibatalkan dan stok dipulihkan.',
        };
      });
    },
  };
}
