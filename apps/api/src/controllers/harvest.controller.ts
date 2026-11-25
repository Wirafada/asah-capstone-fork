import type { RequestHandler } from 'express';
import type { HarvestService } from '../services/harvest.service.js';
import type {
  HarvestIdParams,
  ListHarvestsQuery,
  SaveHarvestInput,
} from '../validation/harvest.js';

export function createHarvestController(service: HarvestService) {
  const createHarvest: RequestHandler = async (_req, res) => {
    const adminUserId = res.locals.auth.user.id;
    const payload = res.locals.validated.body as SaveHarvestInput;
    const result = await service.createHarvest(adminUserId, payload);
    res.status(201).json({
      data: {
        harvest: result.harvest,
        message: result.message,
      },
    });
  };

  const listHarvests: RequestHandler = async (_req, res) => {
    const query = res.locals.validated.query as ListHarvestsQuery;
    const result = await service.listHarvests(query);
    res.json({
      data: {
        harvests: result.harvests,
        summary: result.summary,
        pagination: result.pagination,
      },
    });
  };

  const updateHarvest: RequestHandler = async (_req, res) => {
    const adminUserId = res.locals.auth.user.id;
    const { id } = res.locals.validated.params as HarvestIdParams;
    const payload = res.locals.validated.body as SaveHarvestInput;
    const result = await service.updateHarvest(id, adminUserId, payload);
    res.json({
      data: {
        harvest: result.harvest,
        message: result.message,
      },
    });
  };

  const deleteHarvest: RequestHandler = async (_req, res) => {
    const { id } = res.locals.validated.params as HarvestIdParams;
    const result = await service.deleteHarvest(id);
    res.json({
      data: {
        deletedId: result.deletedId,
        message: result.message,
      },
    });
  };

  return { createHarvest, listHarvests, updateHarvest, deleteHarvest };
}
