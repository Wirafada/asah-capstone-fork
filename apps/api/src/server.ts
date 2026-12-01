import 'dotenv/config';
import { createApp } from './app.js';
import { parseAuthEnvironment } from './config/auth-env.js';
import { parseEnvironment } from './config/env.js';
import { createPool } from './db/pool.js';
import { createAdminAuthMiddleware } from './middleware/admin-auth.js';
import { createAuthHttp } from './routes/auth.js';
import { createDashboardHttp } from './routes/dashboard.js';
import { createExportHttp } from './routes/export.js';
import { createHarvestHttp } from './routes/harvest.js';
import { createInventoryHttp } from './routes/inventory.js';
import { createProductHttp } from './routes/product.js';
import { createTransactionHttp } from './routes/transaction.js';
import { createAuthService } from './services/auth.service.js';
import { createDashboardService } from './services/dashboard.service.js';
import { createExportService } from './services/export.service.js';
import { createHarvestService } from './services/harvest.service.js';
import { createInventoryService } from './services/inventory.service.js';
import { createProductService } from './services/product.service.js';
import { createTransactionService } from './services/transaction.service.js';
import { AuthRepository } from './repositories/auth.repository.js';
import { createMailer } from './services/mailer.js';

const config = parseEnvironment(process.env);
const authConfig = parseAuthEnvironment(process.env);
if (
  config.NODE_ENV === 'production' &&
  (!config.CLIENT_ORIGIN.startsWith('https://') ||
    !config.ADMIN_ORIGIN.startsWith('https://'))
) {
  throw new Error(
    'CLIENT_ORIGIN dan ADMIN_ORIGIN wajib menggunakan HTTPS dalam production.',
  );
}
const pool = createPool(authConfig.DATABASE_URL);
const mailer = createMailer(authConfig);
const authService = createAuthService(
  pool,
  authConfig,
  config.ADMIN_ORIGIN,
  mailer,
);
const auth = createAuthHttp(authService, authConfig, config);
const adminMiddleware = createAdminAuthMiddleware(
  authService,
  config.ADMIN_ORIGIN,
);
const productRouters = createProductHttp(
  createProductService(pool),
  adminMiddleware,
);
const inventoryRouter = createInventoryHttp(
  createInventoryService(pool),
  adminMiddleware,
);
const harvestRouter = createHarvestHttp(
  createHarvestService(pool),
  adminMiddleware,
);
const transactionRouter = createTransactionHttp(
  createTransactionService(pool),
  adminMiddleware,
);
const dashboardRouter = createDashboardHttp(
  createDashboardService(pool),
  adminMiddleware,
);
const exportRouter = createExportHttp(
  createExportService(pool),
  adminMiddleware,
);
const server = createApp(
  config,
  auth.router,
  productRouters,
  inventoryRouter,
  harvestRouter,
  transactionRouter,
  dashboardRouter,
  exportRouter,
).listen(config.PORT, () => {
  console.info(`API listening on http://localhost:${config.PORT}`);
});

server.on('error', (error) => {
  console.error('API failed to start:', error.message);
  process.exitCode = 1;
});

let cleanup: Promise<void> = Promise.resolve();
let cleaning = false;
const cleanupTimer = setInterval(() => {
  if (cleaning) return;
  cleaning = true;
  cleanup = new AuthRepository(pool)
    .cleanupExpired()
    .catch(() => console.error('Pembersihan sesi kedaluwarsa gagal.'))
    .finally(() => {
      cleaning = false;
    });
}, 60_000);
cleanupTimer.unref();

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(cleanupTimer);
  console.info(`${signal} received; closing the HTTP server.`);
  const timeout = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);
  timeout.unref();

  server.close(async (error) => {
    if (error) {
      console.error('API shutdown failed:', error.message);
      process.exitCode = 1;
    }
    try {
      await auth.drain();
      await cleanup;
      mailer?.close();
      await pool.end();
    } catch {
      console.error('Gagal menutup koneksi layanan.');
      process.exitCode = 1;
    } finally {
      clearTimeout(timeout);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
