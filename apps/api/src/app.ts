import cors from 'cors';
import express from 'express';
import type { Environment } from './config/env.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

export function createApp(
  config: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'>,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/v1', apiRouter);
  app.use(notFound);
  app.use(errorHandler(config.NODE_ENV));
  return app;
}
