import { type Options, rateLimit } from 'express-rate-limit';
import { config } from '../config.js';

const limiter = (options: Partial<Options>) =>
  rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => config.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'rate_limited', message: 'Too many attempts. Please wait a few minutes.' } });
    },
    ...options,
  });

const MINUTES = 60_000;

/** Password guessing, sign-up spam, reset spam. Successful logins don't count. */
export const authLimit = limiter({ windowMs: 15 * MINUTES, limit: 20, skipSuccessfulRequests: true });
export const resetLimit = limiter({ windowMs: 60 * MINUTES, limit: 5 });
/** Adding a website makes us send requests to a third party. */
export const probeLimit = limiter({
  windowMs: 60 * MINUTES,
  limit: 40,
  keyGenerator: (_req, res) => res.locals.user.id as string,
});
