import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { User, type UserDoc } from '../models/User.js';
import { accountDisabled } from '../services/auth.js';
import { ACCESS_TTL_S, REFRESH_TTL_S, sessionExpired, type TokenPair, verifyAccessToken } from '../services/tokens.js';

declare module 'express-serve-static-core' {
  interface Locals {
    user: UserDoc;
  }
}

export const ACCESS_COOKIE = 'fp_access';
export const REFRESH_COOKIE = 'fp_refresh';

const cookie: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: config.NODE_ENV === 'production',
  path: '/',
};

export function setSessionCookies(res: Response, tokens: TokenPair) {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...cookie, maxAge: ACCESS_TTL_S * 1000 });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...cookie, maxAge: REFRESH_TTL_S * 1000 });
}

export function clearSessionCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, cookie);
  res.clearCookie(REFRESH_COOKIE, cookie);
}

/** Loads the user on every request, so disabling an account takes effect at once. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies[ACCESS_COOKIE];
  if (!token) throw sessionExpired();
  const user = await User.findById(await verifyAccessToken(token));
  if (!user) throw sessionExpired();
  if (user.disabledAt) throw accountDisabled();
  res.locals.user = user;
  next();
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (res.locals.user.role !== 'admin') throw new HttpError(403, 'forbidden', 'Only admins can do this');
  next();
}

/**
 * CSRF guard on top of SameSite=Lax. Browsers attach Origin to every
 * cross-site write, so one that isn't ours is refused.
 */
export function checkOrigin(req: Request, _res: Response, next: NextFunction) {
  const origin = req.get('origin');
  const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (isWrite && origin && origin !== config.WEB_ORIGIN) {
    throw new HttpError(403, 'bad_origin', 'Request blocked: unknown origin');
  }
  next();
}
