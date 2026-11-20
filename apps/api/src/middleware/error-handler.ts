import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Environment } from '../config/env.js';

export interface ErrorDetail {
  path: string;
  message: string;
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(
    new HttpError(404, 'NOT_FOUND', 'The requested resource was not found.'),
  );
};

export function errorHandler(
  environment: Environment['NODE_ENV'],
): ErrorRequestHandler {
  return (error: unknown, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    let failure: HttpError;
    if (error instanceof HttpError) {
      failure = error;
    } else if (
      error instanceof SyntaxError &&
      'type' in error &&
      error.type === 'entity.parse.failed'
    ) {
      failure = new HttpError(
        400,
        'INVALID_JSON',
        'Request body must contain valid JSON.',
      );
    } else if (
      error instanceof Error &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      failure = new HttpError(
        413,
        'PAYLOAD_TOO_LARGE',
        'Request body is too large.',
      );
    } else {
      if (environment !== 'test') console.error(error);
      failure = new HttpError(
        500,
        'INTERNAL_ERROR',
        'An unexpected error occurred.',
      );
    }

    response.status(failure.status).json({
      error: {
        code: failure.code,
        message: failure.message,
        ...(failure.details?.length ? { details: failure.details } : {}),
      },
    });
  };
}
