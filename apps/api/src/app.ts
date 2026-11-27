import cors from 'cors';
import express, { type Router } from 'express';
import type { Environment } from './config/env.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

export function createApp(
  config: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'>,
  authRouter?: Router,
  productRouters?: { publicRouter: Router; adminRouter: Router },
  inventoryRouter?: Router,
  harvestRouter?: Router,
  transactionRouter?: Router,
  dashboardRouter?: Router,
  exportRouter?: Router,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use(
    cors({
      origin: config.CLIENT_ORIGIN,
      credentials: true,
      exposedHeaders: ['Content-Disposition'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  if (authRouter) app.use('/api/v1/auth', authRouter);
  if (productRouters) {
    app.use('/api/v1/product', productRouters.publicRouter);
    app.use('/api/v1/admin/product', productRouters.adminRouter);
  }
  if (inventoryRouter) {
    app.use('/api/v1/admin/inventory', inventoryRouter);
  }
  if (harvestRouter) {
    app.use('/api/v1/admin/harvests', harvestRouter);
  }
  if (transactionRouter) {
    app.use('/api/v1/admin/transactions', transactionRouter);
  }
  if (dashboardRouter) {
    app.use('/api/v1/admin/dashboard', dashboardRouter);
  }
  if (exportRouter) {
    app.use('/api/v1/admin/exports', exportRouter);
  }
  app.use('/api/v1', apiRouter);
  app.use(notFound);
  app.use(errorHandler(config.NODE_ENV));
  return app;
}
