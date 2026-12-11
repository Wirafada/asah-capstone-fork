import type { RequestHandler } from 'express';
import type { SeoService } from '../services/seo.service.js';

export function createSeoController(service: SeoService) {
  const getRobotsTxt: RequestHandler = (_req, res) => {
    res
      .type('text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(service.getRobotsTxt());
  };

  const getSitemapXml: RequestHandler = async (_req, res) => {
    const xml = await service.getSitemapXml();
    res
      .type('application/xml; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=3600')
      .send(xml);
  };

  const getLlmsTxt: RequestHandler = async (_req, res) => {
    const content = await service.getLlmsTxt();
    res
      .type('text/plain; charset=utf-8')
      .setHeader('Cache-Control', 'public, max-age=300')
      .send(content);
  };

  const getStorefrontHtml: RequestHandler = async (_req, res) => {
    const html = await service.getStorefrontHtml();
    res
      .type('text/html; charset=utf-8')
      .setHeader('Cache-Control', 'no-cache')
      .send(html);
  };

  return {
    getRobotsTxt,
    getSitemapXml,
    getLlmsTxt,
    getStorefrontHtml,
  };
}
