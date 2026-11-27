import { createTransactionController } from '../controllers/transaction.controller.js';
import {
  createAdminRouter,
  type AdminMiddleware,
  type RateLimitConfig,
} from '../middleware/admin-router.js';
import type { TransactionService } from '../services/transaction.service.js';
import {
  createTransactionSchema,
  listTransactionsQuerySchema,
  transactionIdParamsSchema,
  voidTransactionSchema,
} from '../validation/transaction.js';
import { validate } from '../validation/validate.js';

export function createTransactionHttp(
  service: TransactionService,
  middleware: AdminMiddleware,
  rateLimitConfig?: RateLimitConfig,
) {
  const controller = createTransactionController(service);
  const router = createAdminRouter(middleware, rateLimitConfig);

  router.get(
    '/',
    validate({ query: listTransactionsQuerySchema }),
    controller.listTransactions,
  );
  router.post(
    '/',
    validate({ body: createTransactionSchema }),
    controller.createTransaction,
  );
  router.post(
    '/:id/void',
    validate({
      params: transactionIdParamsSchema,
      body: voidTransactionSchema,
    }),
    controller.voidTransaction,
  );

  return router;
}
