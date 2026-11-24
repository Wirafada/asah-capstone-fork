import type { RequestHandler } from 'express';
import type { ProductService } from '../services/product.service.js';
import type { UpdateProductInput } from '../validation/product.js';

export function createProductController(service: ProductService) {
  const getPublic: RequestHandler = async (_req, res) => {
    const product = await service.getPublicProduct();
    res.json({ data: { product } });
  };

  const getAdmin: RequestHandler = async (_req, res) => {
    const product = await service.getAdminProduct();
    res.json({ data: { product } });
  };

  const updateAdmin: RequestHandler = async (_req, res) => {
    const payload = res.locals.validated.body as UpdateProductInput;
    const product = await service.updateAdminProduct(payload);
    res.json({
      data: {
        product,
        message: 'Pengaturan produk dan toko berhasil disimpan.',
      },
    });
  };

  return { getPublic, getAdmin, updateAdmin };
}
