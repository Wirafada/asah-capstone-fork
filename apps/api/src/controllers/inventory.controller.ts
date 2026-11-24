import type { RequestHandler } from 'express';
import type { InventoryService } from '../services/inventory.service.js';
import type {
  ListMovementsQuery,
  RecordMovementInput,
} from '../validation/inventory.js';

export function createInventoryController(service: InventoryService) {
  const recordMovement: RequestHandler = async (_req, res) => {
    const adminUserId = res.locals.auth.user.id;
    const payload = res.locals.validated.body as RecordMovementInput;
    const result = await service.recordMovement(adminUserId, payload);
    res.status(201).json({
      data: {
        product: result.product,
        movement: result.movement,
        message: result.message,
      },
    });
  };

  const listMovements: RequestHandler = async (_req, res) => {
    const query = res.locals.validated.query as ListMovementsQuery;
    const result = await service.listMovements(query);
    res.json({
      data: {
        movements: result.movements,
        pagination: result.pagination,
      },
    });
  };

  return { recordMovement, listMovements };
}
