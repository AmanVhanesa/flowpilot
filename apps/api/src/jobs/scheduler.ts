import cron from 'node-cron';
import { logger } from '../lib/logger.js';
import { User } from '../models/User.js';
import { Website, type WebsiteDoc } from '../models/Website.js';
import { getUserPlan } from '../services/plans.js';
import { enqueue } from './queue.js';

const BATCH = 500;

/** The first slot after `now`, keeping the original rhythm and skipping any that were missed. */
export function nextSlot(from: Date, intervalMinutes: number, now: Date): Date {
  const step = intervalMinutes * 60_000;
  const elapsed = Math.max(0, now.getTime() - from.getTime());
  return new Date(from.getTime() + (Math.floor(elapsed / step) + 1) * step);
}

/**
 * Queues the audit a website is due for and moves it to its next slot.
 * Dying between the two steps is harmless: the next tick repeats the same slot,
 * and the unique run key turns the second insert into a no-op.
 */
export async function scheduleWebsite(website: WebsiteDoc, now = new Date()) {
  const slot = website.nextRunAt;
  const owner = await User.findById(website.user, 'disabledAt');
  const plan = await getUserPlan(website.user);

  const run =
    owner && !owner.disabledAt
      ? await enqueue({ website: website._id, user: website.user, slot: slot.toISOString(), trigger: 'schedule', plan })
      : null;

  // The plan minimum is applied again here in case a stored interval is out of date.
  const interval = Math.max(website.intervalMinutes, plan.minIntervalMinutes);
  await Website.updateOne({ _id: website._id, nextRunAt: slot }, { nextRunAt: nextSlot(slot, interval, now) });
  return run;
}

export async function tick(now = new Date()) {
  const due = await Website.find({ status: 'active', nextRunAt: { $lte: now } })
    .sort({ nextRunAt: 1 })
    .limit(BATCH);
  for (const website of due) {
    try {
      await scheduleWebsite(website, now);
    } catch (err) {
      logger.error({ err, website: website.id }, 'could not schedule website');
    }
  }
}

export function startScheduler(extraWork: () => Promise<void> = async () => {}) {
  const run = async () => {
    try {
      await tick();
      await extraWork();
    } catch (err) {
      logger.error({ err }, 'scheduler tick failed');
    }
  };
  const task = cron.schedule('* * * * *', run, { noOverlap: true });
  void run(); // catch up on whatever came due while we were down
  return task;
}
