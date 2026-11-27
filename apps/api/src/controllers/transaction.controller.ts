import type { RequestHandler } from 'express';
import type { TransactionService } from '../services/transaction.service.js';
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
  TransactionIdParams,
  VoidTransactionInput,
} from '../validation/transaction.js';

export function createTransactionController(service: TransactionService) {
  const createTransaction: RequestHandler = async (_req, res) => {
    const adminUserId = res.locals.auth.user.id;
    const payload = res.locals.validated.body as CreateTransactionInput;
    const result = await service.createTransaction(adminUserId, payload);
    res.status(201).json({
      data: {
        transaction: result.transaction,
        product: result.product,
        movement: result.movement,
        message: result.message,
      },
    });
  };

  const listTransactions: RequestHandler = async (_req, res) => {
    const query = res.locals.validated.query as ListTransactionsQuery;
    const result = await service.listTransactions(query);
    res.json({
      data: {
        transactions: result.transactions,
        summary: result.summary,
        pagination: result.pagination,
      },
    });
  };

  const voidTransaction: RequestHandler = async (_req, res) => {
    const adminUserId = res.locals.auth.user.id;
    const { id } = res.locals.validated.params as TransactionIdParams;
    const payload = res.locals.validated.body as VoidTransactionInput;
    const result = await service.voidTransaction(id, adminUserId, payload);
    res.json({
      data: {
        transaction: result.transaction,
        product: result.product,
        movement: result.movement,
        message: result.message,
      },
    });
  };

  return { createTransaction, listTransactions, voidTransaction };
}
