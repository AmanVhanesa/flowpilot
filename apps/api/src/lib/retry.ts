/** Thrown for problems that are expected to clear up on their own. */
export class TransientError extends Error {
  constructor(
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** 30 s, 2 min, 8 min… with ±20% jitter so failed jobs don't come back in a herd. */
export function backoffMs(attempt: number, random = Math.random): number {
  const base = 30_000 * 4 ** (attempt - 1);
  return Math.round(Math.min(base, 30 * 60_000) * (0.8 + random() * 0.4));
}
