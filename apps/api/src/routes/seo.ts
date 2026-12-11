import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createSeoController } from '../controllers/seo.controller.js';
import type { RateLimitConfig } from '../middleware/admin-router.js';
import { HttpError } from '../middleware/error-handler.js';
import type { SeoService } from '../services/seo.service.js';

export function createSeoHttp(
  service: SeoService,
  rateLimitConfig: RateLimitConfig = { windowMs: 60_000, limit: 120 },
): Router {
  const controller = createSeoController(service);
  const router = Router();
  const limiter = rateLimit({
    ...rateLimitConfig,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new HttpError(
          429,
          'RATE_LIMITED',
          'Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.',
        ),
      ),
  });

  router.use(limiter);
  router.get('/robots.txt', controller.getRobotsTxt);
  router.get('/sitemap.xml', controller.getSitemapXml);
  router.get('/llms.txt', controller.getLlmsTxt);
  router.get('/storefront', controller.getStorefrontHtml);

  return router;
}
