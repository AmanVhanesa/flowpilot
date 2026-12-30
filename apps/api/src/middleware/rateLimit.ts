import type { Request } from 'express';
import { ipKeyGenerator, type Options, rateLimit } from 'express-rate-limit';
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

/**
 * Per address and account. In production, requests come through the frontend's
 * proxy, so many people can share an IP and must not lock each other out.
 */
const ipAndEmail = (req: Request) => {
  const email: unknown = req.body?.email;
  return `${ipKeyGenerator(req.ip ?? '')}|${typeof email === 'string' ? email.toLowerCase() : ''}`;
};

/** Password guessing. Successful logins don't count. */
export const authLimit = limiter({ windowMs: 15 * MINUTES, limit: 10, skipSuccessfulRequests: true, keyGenerator: ipAndEmail });
export const resetLimit = limiter({ windowMs: 60 * MINUTES, limit: 5, keyGenerator: ipAndEmail });
/** Adding a website makes us send requests to a third party. */
export const probeLimit = limiter({
  windowMs: 60 * MINUTES,
  limit: 40,
  keyGenerator: (_req, res) => res.locals.user.id as string,
});
