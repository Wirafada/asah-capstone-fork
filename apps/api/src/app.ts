import cors from 'cors';
import express, { type Router } from 'express';
import type { Environment } from './config/env.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

export function createApp(
  config: Pick<Environment, 'NODE_ENV' | 'CLIENT_ORIGIN'>,
  authRouter?: Router,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  if (authRouter) app.use('/api/v1/auth', authRouter);
  app.use('/api/v1', apiRouter);
  app.use(notFound);
  app.use(errorHandler(config.NODE_ENV));
  return app;
}
