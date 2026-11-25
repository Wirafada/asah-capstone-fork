import type { Pool } from 'pg';
import { HttpError } from '../middleware/error-handler.js';
import {
  HarvestRepository,
  type HarvestPagination,
  type HarvestRecord,
  type HarvestSummary,
} from '../repositories/harvest.repository.js';
import type {
  ListHarvestsQuery,
  SaveHarvestInput,
} from '../validation/harvest.js';

export interface SaveHarvestResult {
  harvest: HarvestRecord;
  message: string;
}

export interface ListHarvestsResult {
  harvests: HarvestRecord[];
  summary: HarvestSummary;
  pagination: HarvestPagination;
}

export interface DeleteHarvestResult {
  deletedId: string;
  message: string;
}

export interface HarvestService {
  createHarvest(
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<SaveHarvestResult>;
  listHarvests(query: ListHarvestsQuery): Promise<ListHarvestsResult>;
  updateHarvest(
    id: string,
    adminUserId: string,
    input: SaveHarvestInput,
  ): Promise<SaveHarvestResult>;
  deleteHarvest(id: string): Promise<DeleteHarvestResult>;
}

export function createHarvestService(pool: Pool): HarvestService {
  return {
    async createHarvest(adminUserId, input) {
      const repo = new HarvestRepository(pool);
      const harvest = await repo.create(adminUserId, input);
      return {
        harvest,
        message: 'Catatan panen berhasil disimpan.',
      };
    },

    async listHarvests(query) {
      const repo = new HarvestRepository(pool);
      return repo.list(query);
    },

    async updateHarvest(id, adminUserId, input) {
      const repo = new HarvestRepository(pool);
      const harvest = await repo.updateById(id, adminUserId, input);
      if (!harvest) {
        throw new HttpError(
          404,
          'HARVEST_NOT_FOUND',
          'Catatan panen tidak ditemukan.',
        );
      }
      return {
        harvest,
        message: 'Catatan panen berhasil diperbarui.',
      };
    },

    async deleteHarvest(id) {
      const repo = new HarvestRepository(pool);
      const deleted = await repo.deleteById(id);
      if (!deleted) {
        throw new HttpError(
          404,
          'HARVEST_NOT_FOUND',
          'Catatan panen tidak ditemukan.',
        );
      }
      return {
        deletedId: id,
        message: 'Catatan panen berhasil dihapus.',
      };
    },
  };
}
