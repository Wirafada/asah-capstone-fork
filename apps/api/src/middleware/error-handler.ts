import type { ErrorRequestHandler, RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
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
    public readonly meta?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const notFound: RequestHandler = (_request, _response, next) => {
  next(
    new HttpError(
      404,
      'NOT_FOUND',
      'Sumber daya yang diminta tidak ditemukan.',
    ),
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
        'Data permintaan harus menggunakan format JSON yang valid.',
      );
    } else if (
      error instanceof Error &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      failure = new HttpError(
        413,
        'PAYLOAD_TOO_LARGE',
        'Data permintaan terlalu besar.',
      );
    } else {
      if (environment !== 'test')
        console.error('Terjadi kesalahan internal pada API.', {
          requestId: randomUUID(),
          method: _request.method,
          // Route template only: never log URLs, bodies, headers, or error messages.
          operation:
            typeof _request.route?.path === 'string'
              ? _request.route.path
              : 'unmatched',
          errorType:
            error instanceof Error && /^[A-Za-z]+Error$/.test(error.name)
              ? error.name
              : 'Error',
          code:
            error &&
            typeof error === 'object' &&
            'code' in error &&
            typeof error.code === 'string' &&
            /^[A-Z0-9_]{1,40}$/.test(error.code)
              ? error.code
              : undefined,
          // Extract only source locations, excluding messages and arbitrary stack text.
          stack:
            error instanceof Error
              ? error.stack
                  ?.split('\n')
                  .slice(1)
                  .flatMap(
                    (line) =>
                      line.match(
                        /(?:file:\/\/)?(?:\/?[\w.@-]+\/)*[\w.-]+\.[cm]?[jt]sx?:\d+:\d+/g,
                      ) ?? [],
                  )
              : [],
        });
      failure = new HttpError(
        500,
        'INTERNAL_ERROR',
        'Layanan sedang mengalami gangguan. Silakan coba lagi nanti.',
      );
    }

    response.status(failure.status).json({
      error: {
        code: failure.code,
        message: failure.message,
        ...(failure.details?.length ? { details: failure.details } : {}),
        ...(failure.meta ? { meta: failure.meta } : {}),
      },
    });
  };
}
