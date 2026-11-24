import type { Pool } from 'pg';
import { HttpError } from '../middleware/error-handler.js';
import {
  ProductRepository,
  type AdminProduct,
  type PublicProduct,
} from '../repositories/product.repository.js';
import type { UpdateProductInput } from '../validation/product.js';

export interface ProductService {
  getPublicProduct(): Promise<PublicProduct>;
  getAdminProduct(): Promise<AdminProduct>;
  updateAdminProduct(input: UpdateProductInput): Promise<AdminProduct>;
}

export function createProductService(pool: Pool): ProductService {
  const repository = new ProductRepository(pool);

  return {
    async getPublicProduct() {
      const product = await repository.findActivePublic();
      if (!product) {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Produk belum tersedia.');
      }
      return product;
    },

    async getAdminProduct() {
      const product = await repository.findPrimaryAdmin();
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
        );
      }
      return product;
    },

    async updateAdminProduct(input) {
      const updated = await repository.updatePrimary(input);
      if (!updated) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Konfigurasi produk belum ditemukan. Jalankan seeder produk terlebih dahulu.',
        );
      }
      return updated;
    },
  };
}
