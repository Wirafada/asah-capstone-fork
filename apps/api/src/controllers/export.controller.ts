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

async function waitForDrain(
  res: Response,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted || res.writableEnded) return false;
  try {
    await once(res, 'drain', { signal });
    return !signal.aborted && !res.writableEnded;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return false;
    }
    throw error;
  }
}

async function sendCsvStream(
  req: Request,
  res: Response,
  result: CsvExportStream,
) {
  const safeFilename = sanitizeDownloadFilename(result.filename);
  const iterator = result.chunks[Symbol.asyncIterator]();
  const closeController = new AbortController();
  let clientClosed = false;
  let iteratorClosed = false;
  const closeIterator = async () => {
    if (iteratorClosed) return;
    iteratorClosed = true;
    await iterator.return?.().catch(() => undefined);
  };

  const onClose = () => {
    if (!res.writableFinished) {
      clientClosed = true;
      closeController.abort();
    }
  };
  req.on('close', onClose);
  res.on('close', onClose);

  try {
    // Pull first chunk before sending headers so initial DB/query errors return JSON 500 instead of truncated 200 CSV.
    const first = await iterator.next();
    if (clientClosed) {
      await closeIterator();
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeFilename}"`,
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders();

    if (!first.done && !clientClosed && !res.writableEnded) {
      const canContinue = res.write(first.value, 'utf8');
      if (!canContinue && !(await waitForDrain(res, closeController.signal))) {
        return;
      }

      while (!clientClosed && !res.writableEnded) {
        const { value, done } = await iterator.next();
        if (done) break;
        if (clientClosed || res.writableEnded) break;
        const nextCanContinue = res.write(value, 'utf8');
        if (
          !nextCanContinue &&
          !(await waitForDrain(res, closeController.signal))
        ) {
          break;
        }
      }
    }
    if (!clientClosed && !res.writableEnded) {
      res.end();
    }
  } catch (error) {
    await closeIterator();
    if (!res.headersSent) {
      throw error;
    }
    res.destroy(error instanceof Error ? error : undefined);
  } finally {
    req.off('close', onClose);
    res.off('close', onClose);
    if (clientClosed) {
      await closeIterator();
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
