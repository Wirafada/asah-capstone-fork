import type { RequestHandler } from 'express';
import type { Schema } from 'joi';
import { HttpError } from '../middleware/error-handler.js';

type RequestPart = 'body' | 'query' | 'params';
export type ValidatedRequest = Partial<Record<RequestPart, unknown>>;

/** Validated and converted inputs are available on response.locals.validated. */
export function validate(
  schemas: Partial<Record<RequestPart, Schema>>,
): RequestHandler {
  return (request, response, next) => {
    const validated: ValidatedRequest = {};
    const details: { path: string; message: string }[] = [];

    for (const part of ['body', 'query', 'params'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const { error, value } = schema.validate(request[part], {
        abortEarly: false,
      });
      if (error) {
        details.push(
          ...error.details.map((detail) => ({
            path: [part, ...detail.path].join('.'),
            message: detail.message,
          })),
        );
      } else {
        validated[part] = value as unknown;
      }
    }

    if (details.length) {
      next(
        new HttpError(
          400,
          'VALIDATION_ERROR',
          'Periksa kembali data yang Anda masukkan.',
          details,
        ),
      );
      return;
    }

    response.locals.validated = validated;
    next();
  };
}
