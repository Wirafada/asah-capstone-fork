import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import type { Environment } from '../config/env.js';
import {
  buildOpenApiSpec,
  getDeveloperDocsPayload,
} from '../data/developer-docs.js';
import { HttpError } from '../middleware/error-handler.js';
import type { DeveloperAuthService } from '../services/developer-auth.service.js';
import type { DeveloperUnlockInput } from '../validation/developer.js';

export const developerCookieName = 'developer_session';
const DEVELOPER_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function createDeveloperController(
  service: DeveloperAuthService,
  environment: Environment['NODE_ENV'],
) {
  const cookieOptions: CookieOptions = {
    httpOnly: true,
    secure: environment === 'production',
    sameSite: environment === 'production' ? 'none' : 'lax',
    path: '/api/v1/developer',
  };

  const readSessionCookie = (req: Request): string | undefined => {
    const value: unknown = req.cookies?.[developerCookieName];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  };

  const clearCookie = (res: Response) =>
    res.clearCookie(developerCookieName, cookieOptions);

  const isRequestUnlocked = async (req: Request): Promise<boolean> => {
    if (!service.isGateEnabled()) return true;
    const token = readSessionCookie(req);
    if (!token) return false;
    return service.verifySessionToken(token);
  };

  const requireAccess: RequestHandler = async (req, res, next) => {
    if (await isRequestUnlocked(req)) {
      next();
      return;
    }
    clearCookie(res);
    throw new HttpError(
      401,
      'DEVELOPER_AUTH_REQUIRED',
      'Developer access key is required.',
    );
  };

  const getSession: RequestHandler = async (req, res) => {
    const gateEnabled = service.isGateEnabled();
    const unlocked = await isRequestUnlocked(req);
    res.json({ data: { unlocked, gateEnabled } });
  };

  const unlock: RequestHandler = async (_req, res) => {
    const gateEnabled = service.isGateEnabled();
    if (!gateEnabled) {
      res.json({ data: { unlocked: true, gateEnabled: false } });
      return;
    }

    const { accessKey } = res.locals.validated.body as DeveloperUnlockInput;
    if (!service.verifyAccessKey(accessKey)) {
      throw new HttpError(
        401,
        'INVALID_DEVELOPER_KEY',
        'Invalid developer access key.',
      );
    }

    const token = await service.issueSessionToken();
    res.cookie(developerCookieName, token, {
      ...cookieOptions,
      maxAge: DEVELOPER_SESSION_MAX_AGE_MS,
    });
    res.json({ data: { unlocked: true, gateEnabled: true } });
  };

  const logout: RequestHandler = (_req, res) => {
    clearCookie(res);
    res.json({ data: { unlocked: false } });
  };

  const getDocs: RequestHandler = (_req, res) => {
    res.json({ data: getDeveloperDocsPayload() });
  };

  const getOpenApiSpec: RequestHandler = (req, res) => {
    if (req.query.download === '1') {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="usaha-gurame-openapi.json"',
      );
    }
    res.json(buildOpenApiSpec('/api/v1'));
  };

  return {
    requireAccess,
    getSession,
    unlock,
    logout,
    getDocs,
    getOpenApiSpec,
  };
}
