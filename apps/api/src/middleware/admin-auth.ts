import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { Environment } from '../config/env.js';
import { HttpError } from './error-handler.js';
import type { AuthService } from '../services/auth.service.js';

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function matchesApiKey(
  candidate: string | undefined,
  expectedDigest: Buffer,
): boolean {
  if (!candidate) return false;
  return timingSafeEqual(sha256Digest(candidate), expectedDigest);
}

export function createAdminAuthMiddleware(
  authService: Pick<AuthService, 'authenticate'>,
  allowedOrigins: Environment['CLIENT_ORIGIN'] | readonly string[],
  dsApiKey?: string,
  nodeEnv: Environment['NODE_ENV'] = 'development',
) {
  const originAllowlist = new Set(
    Array.isArray(allowedOrigins) ? allowedOrigins : [allowedOrigins],
  );
  const expectedDsDigest = dsApiKey ? sha256Digest(dsApiKey) : null;

  const requireAdminAuth: RequestHandler = async (req, res, next) => {
    const bearerMatch = /^Bearer ([^\s]+)$/i.exec(
      req.get('Authorization') ?? '',
    );
    const headerApiKey = req.get('X-API-Key')?.trim();
    const isReadOnlyGet = req.method.toUpperCase() === 'GET';
    const matchesDsKey =
      expectedDsDigest !== null &&
      (matchesApiKey(headerApiKey, expectedDsDigest) ||
        matchesApiKey(bearerMatch?.[1], expectedDsDigest));

    if (matchesDsKey) {
      if (!isReadOnlyGet) {
        throw new HttpError(
          403,
          'READ_ONLY_API_KEY',
          'DS_API_KEY hanya diizinkan untuk permintaan baca (GET).',
        );
      }
      res.locals.auth = {
        user: {
          id: 'ds-service',
          name: 'DS Service',
          email: '',
          role: 'ds_reader',
        },
        sessionId: 'ds-api-key',
      };
      next();
      return;
    }

    if (!bearerMatch?.[1]) {
      throw new HttpError(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk untuk melanjutkan.',
      );
    }
    const auth = await authService.authenticate(bearerMatch[1]);
    if (auth.user.role !== 'admin') {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Akses hanya tersedia untuk admin.',
      );
    }
    res.locals.auth = auth;
    next();
  };

  const requireCsrf: RequestHandler = (req, _res, next) => {
    if (!mutatingMethods.has(req.method.toUpperCase())) {
      next();
      return;
    }
    const requestOrigin = req.get('Origin');
    const missingOriginInProd = nodeEnv === 'production' && !requestOrigin;
    if (
      req.get('X-CSRF-Protection') !== '1' ||
      missingOriginInProd ||
      (requestOrigin && !originAllowlist.has(requestOrigin))
    ) {
      throw new HttpError(
        403,
        'FORBIDDEN_ORIGIN',
        'Permintaan tidak diizinkan. Muat ulang halaman dan coba lagi.',
      );
    }
    next();
  };

  return { requireAdminAuth, requireCsrf };
}
