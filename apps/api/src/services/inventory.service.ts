import type { Pool } from 'pg';
import { transaction } from '../db/pool.js';
import { HttpError } from '../middleware/error-handler.js';
import {
  InventoryRepository,
  type InventoryMovement,
  type MovementPagination,
} from '../repositories/inventory.repository.js';
import {
  ProductRepository,
  type AdminProduct,
} from '../repositories/product.repository.js';
import type {
  ListMovementsQuery,
  RecordMovementInput,
} from '../validation/inventory.js';

const MAX_WEIGHT_HUNDREDTHS = 9_999_999_999;
const MAX_FISH_COUNT = 2_147_483_647;

export interface RecordMovementResult {
  product: AdminProduct;
  movement: InventoryMovement;
  message: string;
}

export interface ListMovementsResult {
  movements: InventoryMovement[];
  pagination: MovementPagination;
}

export interface InventoryService {
  recordMovement(
    adminUserId: string,
    input: RecordMovementInput,
  ): Promise<RecordMovementResult>;
  listMovements(query: ListMovementsQuery): Promise<ListMovementsResult>;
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

function resolveMovementDelta(input: RecordMovementInput): {
  deltaWeightHundredths: number;
  deltaFishCount: number;
  successMessage: string;
} {
  switch (input.reason) {
    case 'restock':
      return {
        deltaWeightHundredths: toWeightHundredths(input.weightKg),
        deltaFishCount: input.fishCount,
        successMessage: 'Stok siap jual berhasil ditambahkan.',
      };
    case 'mortality':
      return {
        deltaWeightHundredths: -toWeightHundredths(input.weightKg),
        deltaFishCount: -input.fishCount,
        successMessage: 'Catatan kematian ikan berhasil disimpan.',
      };
    case 'correction':
      return {
        deltaWeightHundredths: toWeightHundredths(input.deltaWeightKg),
        deltaFishCount: input.deltaFishCount,
        successMessage: 'Koreksi stok berhasil disimpan.',
      };
  }
}

export function createInventoryService(pool: Pool): InventoryService {
  return {
    async recordMovement(adminUserId, input) {
      const { deltaWeightHundredths, deltaFishCount, successMessage } =
        resolveMovementDelta(input);

      if (deltaWeightHundredths === 0 && deltaFishCount === 0) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'Perubahan berat atau jumlah ikan tidak boleh keduanya 0.',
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
          currentWeightHundredths + deltaWeightHundredths;
        const nextFishCount = product.availableFishCount + deltaFishCount;

        if (nextWeightHundredths < 0 || nextFishCount < 0) {
          throw new HttpError(
            409,
            'INSUFFICIENT_INVENTORY',
            `Stok tidak mencukupi. Sisa stok saat ini: ${formatIndonesianKg(product.availableWeightKg)} kg (${product.availableFishCount} ekor).`,
          );
        }

        if (
          nextWeightHundredths > MAX_WEIGHT_HUNDREDTHS ||
          nextFishCount > MAX_FISH_COUNT
        ) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'Jumlah stok hasil mutasi melebihi batas maksimum sistem.',
          );
        }

        const inventoryRepo = new InventoryRepository(client);
        const saved = await inventoryRepo.insertMovementAndUpdateStock({
          productId: product.id,
          reason: input.reason,
          deltaWeightKg: deltaWeightHundredths / 100,
          deltaFishCount,
          balanceWeightKg: nextWeightHundredths / 100,
          balanceFishCount: nextFishCount,
          notes: input.notes,
          createdBy: adminUserId,
        });

        return {
          product: saved.product,
          movement: saved.movement,
          message: successMessage,
        };
      });
    },

    async listMovements(query) {
      const productRepo = new ProductRepository(pool);
      const product = await productRepo.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
        );
      }

      const inventoryRepo = new InventoryRepository(pool);
      return inventoryRepo.listByProduct(product.id, query);
    },
  };
}
