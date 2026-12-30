import { createApp } from './app.js';
import { mockGateway } from './billing/index.js';
import { config } from './config.js';
import { connectDb, disconnectDb } from './db.js';
import { startScheduler } from './jobs/scheduler.js';
import { startWorker } from './jobs/worker.js';
import { logger } from './lib/logger.js';

await connectDb(config.MONGODB_URI);

const server = createApp().listen(config.PORT, () => {
  logger.info(
    `API on port ${config.PORT} (billing: ${config.BILLING_PROVIDER}, AI: ${config.AI_PROVIDER}, worker: ${config.RUN_WORKER ? 'on' : 'off'})`,
  );
});

// With RUN_WORKER=false this process only serves requests, and another one does the jobs.
const worker = config.RUN_WORKER ? startWorker(config.WORKER_CONCURRENCY) : null;
const scheduler = config.RUN_WORKER
  ? startScheduler(config.BILLING_PROVIDER === 'mock' ? () => mockGateway.runRenewals() : undefined)
  : null;

async function shutdown() {
  logger.info('shutting down');
  // Runs that don't finish in time are picked up again once their lease expires.
  setTimeout(() => process.exit(0), 20_000).unref();
  server.close();
  await scheduler?.stop();
  await worker?.stop();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
