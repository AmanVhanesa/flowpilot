import type { Types } from 'mongoose';
import { queuePosition } from '../jobs/queue.js';
import { isDuplicateKey } from '../lib/errors.js';
import { type Plan, PLANS } from '../lib/plans.js';
import { AuditRun } from '../models/AuditRun.js';
import { Subscription, type SubscriptionDoc } from '../models/Subscription.js';
import { Website } from '../models/Website.js';

type UserId = Types.ObjectId | string;

/** past_due keeps the plan while the gateway retries the card. Cancelled means Free. */
export function planOf(subscription: Pick<SubscriptionDoc, 'plan' | 'status'> | null): Plan {
  if (!subscription || subscription.status === 'canceled') return PLANS.free;
  return PLANS[subscription.plan];
}

export async function getUserPlan(userId: UserId): Promise<Plan> {
  return planOf(await Subscription.findOne({ user: userId }));
}

/**
 * Brings a user's websites in line with their current plan. Runs after every
 * billing sync and is safe to repeat, so an interrupted run fixes itself.
 *
 * Going down: the oldest active websites stay on, the rest are paused (never
 * deleted) and schedules are slowed to the new minimum.
 * Going up: websites paused by a downgrade resume, oldest first. Websites the
 * user paused stay paused.
 */
export async function enforcePlan(userId: UserId): Promise<void> {
  const plan = await getUserPlan(userId);
  const limit = plan.maxWebsites ?? Infinity;

  await Website.updateMany(
    { user: userId, intervalMinutes: { $lt: plan.minIntervalMinutes } },
    { intervalMinutes: plan.minIntervalMinutes },
  );

  const websites = await Website.find({ user: userId }).sort({ createdAt: 1, _id: 1 });
  const active = websites.filter((w) => w.status === 'active');
  const waiting = websites.filter((w) => w.pausedBy === 'plan');

  const toPause = active.slice(limit).map((w) => w._id);
  const toResume = waiting.slice(0, Math.max(0, limit - active.length)).map((w) => w._id);
  await Website.updateMany({ _id: { $in: toPause } }, { status: 'paused', pausedBy: 'plan' });
  await Website.updateMany({ _id: { $in: toResume } }, { status: 'active', pausedBy: null });

  if (plan.aiSuggestions) await analyseLatestReports(websites.map((w) => w._id), plan);
}

/** After an upgrade, the reports a user already has should get suggestions too. */
async function analyseLatestReports(websiteIds: Types.ObjectId[], plan: Plan) {
  for (const website of websiteIds) {
    const latest = await AuditRun.findOne({ website, status: 'succeeded' }, 'ai.status', { sort: { createdAt: -1 } });
    if (latest?.ai?.status !== 'not_in_plan') continue;
    try {
      await AuditRun.updateOne(
        { _id: latest._id, active: false },
        { status: 'analysing', active: true, attempts: 0, 'ai.status': 'pending', ...queuePosition(plan, new Date()) },
      );
    } catch (err) {
      // A newer run is already on its way and will include the AI step.
      if (!isDuplicateKey(err)) throw err;
    }
  }
}
