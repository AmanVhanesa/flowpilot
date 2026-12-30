import { isValidObjectId } from 'mongoose';
import { HttpError } from '../lib/errors.js';

/** A malformed id can't match anything, so it is a 404 rather than a cast error. */
export function objectId(value: unknown): string {
  if (typeof value === 'string' && isValidObjectId(value)) return value;
  throw new HttpError(404, 'not_found', 'Not found');
}

export function page(value: unknown): number {
  const n = Number(value ?? 1);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : 1;
}
