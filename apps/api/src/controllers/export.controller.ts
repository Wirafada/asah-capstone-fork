import { once } from 'node:events';
import type { Request, RequestHandler, Response } from 'express';
import type {
  CsvExportStream,
  ExportService,
} from '../services/export.service.js';
import type {
  ExportHarvestsQuery,
  ExportMovementsQuery,
  ExportTransactionsQuery,
} from '../validation/dashboard.js';

function sanitizeDownloadFilename(filename: string): string {
  return filename.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function sendCsvStream(
  req: Request,
  res: Response,
  result: CsvExportStream,
) {
  const safeFilename = sanitizeDownloadFilename(result.filename);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeFilename}"`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.flushHeaders();

  const iterator = result.chunks[Symbol.asyncIterator]();
  let clientClosed = false;
  const onClose = () => {
    if (!res.writableFinished) {
      clientClosed = true;
    }
  };
  req.on('close', onClose);
  res.on('close', onClose);

  try {
    while (!clientClosed && !res.writableEnded) {
      const { value, done } = await iterator.next();
      if (done) break;
      if (clientClosed || res.writableEnded) break;
      const canContinue = res.write(value, 'utf8');
      if (!canContinue && !clientClosed) {
        await once(res, 'drain');
      }
    }
    if (!res.writableEnded) {
      res.end();
    }
  } catch (error) {
    await iterator.return?.().catch(() => undefined);
    if (!res.headersSent) {
      throw error;
    }
    res.destroy(error instanceof Error ? error : undefined);
  } finally {
    req.off('close', onClose);
    res.off('close', onClose);
    if (clientClosed) {
      await iterator.return?.().catch(() => undefined);
    }
  }
}

export function createExportController(service: ExportService) {
  const exportTransactions: RequestHandler = async (req, res) => {
    const query = res.locals.validated.query as ExportTransactionsQuery;
    const result = await service.exportTransactionsCsv(query);
    await sendCsvStream(req, res, result);
  };

  const exportHarvests: RequestHandler = async (req, res) => {
    const query = res.locals.validated.query as ExportHarvestsQuery;
    const result = await service.exportHarvestsCsv(query);
    await sendCsvStream(req, res, result);
  };

  const exportInventoryMovements: RequestHandler = async (req, res) => {
    const query = res.locals.validated.query as ExportMovementsQuery;
    const result = await service.exportInventoryMovementsCsv(query);
    await sendCsvStream(req, res, result);
  };

  return { exportTransactions, exportHarvests, exportInventoryMovements };
}
