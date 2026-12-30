import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function handleNotFound(_req: Request, _res: Response) {
  throw new HttpError(404, 'not_found', 'There is nothing at this address');
}

// Express recognises error handlers by their four arguments.
export function handleError(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, fields: err.fields } });
    return;
  }
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const [name, messages] of Object.entries(z.flattenError(err).fieldErrors)) {
      const first = (messages as string[] | undefined)?.[0];
      if (first) fields[name] = first;
    }
    const message = Object.values(fields)[0] ?? 'Check the form and try again';
    res.status(400).json({ error: { code: 'invalid_input', message, fields } });
    return;
  }
  // body-parser errors (bad JSON, too large) carry their own 4xx status.
  const status = (err as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: { code: 'bad_request', message: 'The request could not be read' } });
    return;
  }
  logger.error({ err, path: req.path }, 'request failed');
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong on our side. Please try again.' } });
}
