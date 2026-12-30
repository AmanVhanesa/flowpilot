import { logger } from '../lib/logger.js';
import { processRun } from './processRun.js';
import { claimNext } from './queue.js';

const POLL_MS = 2_000;

/** Keeps up to `concurrency` runs in flight. Any number of processes can do this at once. */
export function startWorker(concurrency: number) {
  const inFlight = new Set<Promise<void>>();
  let stopped = false;
  let filling = false;

  async function fill() {
    if (filling) return;
    filling = true;
    try {
      while (!stopped && inFlight.size < concurrency) {
        const run = await claimNext();
        if (!run) break;
        const job: Promise<void> = processRun(run)
          // Nothing to clean up: the lease runs out and the run is picked up again.
          .catch((err) => logger.error({ err, run: run.id }, 'worker could not finish run'))
          .finally(() => {
            inFlight.delete(job);
            void fill();
          });
        inFlight.add(job);
      }
    } catch (err) {
      logger.error({ err }, 'worker could not reach the queue');
    } finally {
      filling = false;
    }
  }

  const timer = setInterval(() => void fill(), POLL_MS);
  void fill();

  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await Promise.all(inFlight);
    },
  };
}
