import { randomUUID } from 'node:crypto';
import { AuditError } from '../audit/errors.js';
import { probeWebsite } from '../audit/probe.js';
import { enqueue } from '../jobs/queue.js';
import { scheduleWebsite } from '../jobs/scheduler.js';
import { HttpError, isDuplicateKey, notFound } from '../lib/errors.js';
import { INTERVALS, type Plan } from '../lib/plans.js';
import { AuditRun } from '../models/AuditRun.js';
import type { UserDoc } from '../models/User.js';
import { Website, type WebsiteDoc } from '../models/Website.js';
import { getUserPlan } from './plans.js';

export async function listWebsites(user: UserDoc) {
  const websites = await Website.find({ user: user._id }).sort({ createdAt: 1 });
  const latest = await AuditRun.aggregate<{ _id: unknown; run: RunLike }>([
    { $match: { website: { $in: websites.map((w) => w._id) } } },
    { $sort: { website: 1, createdAt: -1 } },
    { $project: { report: 0, 'ai.suggestions': 0 } },
    { $group: { _id: '$website', run: { $first: '$$ROOT' } } },
  ]);
  const runs = new Map(latest.map((l) => [String(l._id), l.run]));
  return websites.map((w) => {
    const run = runs.get(w.id as string);
    return { ...websiteView(w), latestRun: run ? runView(run) : null };
  });
}

export async function getWebsite(user: UserDoc, id: string) {
  const website = await findOwned(user, id);
  return { ...websiteView(website), manualRunAt: await nextManualRun(website, await getUserPlan(user._id)) };
}

export async function createWebsite(user: UserDoc, input: { name?: string; url: string; intervalMinutes: number }) {
  const plan = await getUserPlan(user._id);
  assertInterval(plan, input.intervalMinutes);
  // Cheap check first, so a full account doesn't wait for the probe.
  if (await overLimit(user, plan, 1)) throw limitReached(plan);

  const url = await probe(input.url);
  let website: WebsiteDoc;
  try {
    website = await Website.create({
      user: user._id,
      name: input.name || new URL(url).hostname.replace(/^www\./, ''),
      url,
      intervalMinutes: input.intervalMinutes,
      nextRunAt: new Date(),
    });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const message = 'You have already added this website';
    throw new HttpError(409, 'duplicate_website', message, { url: message });
  }

  // Counted again after the insert: two parallel requests can both pass the
  // first check, but they can't both pass this one.
  if (await overLimit(user, plan, 0)) {
    await Website.deleteOne({ _id: website._id });
    throw limitReached(plan);
  }

  // The first audit goes in the queue right away. If this fails, the next tick does it.
  await scheduleWebsite(website);
  return { ...websiteView(website), latestRun: await latestRunView(website) };
}

export async function updateWebsite(
  user: UserDoc,
  id: string,
  input: { name?: string; intervalMinutes?: number; status?: 'active' | 'paused' },
) {
  const website = await findOwned(user, id);
  const plan = await getUserPlan(user._id);
  const changes: Record<string, unknown> = {};

  if (input.name) changes.name = input.name;
  if (input.intervalMinutes && input.intervalMinutes !== website.intervalMinutes) {
    assertInterval(plan, input.intervalMinutes);
    changes.intervalMinutes = input.intervalMinutes;
    // Count from the last slot, so switching back and forth doesn't earn extra audits.
    const lastSlot = website.nextRunAt.getTime() - website.intervalMinutes * 60_000;
    changes.nextRunAt = new Date(Math.max(Date.now(), lastSlot + input.intervalMinutes * 60_000));
  }
  if (input.status === 'paused' && website.status === 'active') {
    Object.assign(changes, { status: 'paused', pausedBy: 'user' });
  }
  const resuming = input.status === 'active' && website.status === 'paused';
  if (resuming) Object.assign(changes, { status: 'active', pausedBy: null });

  await Website.updateOne({ _id: website._id }, changes);
  if (resuming && (await overLimit(user, plan, 0, 'active'))) {
    await Website.updateOne({ _id: website._id }, { status: 'paused', pausedBy: website.pausedBy });
    throw limitReached(plan);
  }

  const updated = await findOwned(user, id);
  return { ...websiteView(updated), latestRun: await latestRunView(updated) };
}

export async function deleteWebsite(user: UserDoc, id: string) {
  const website = await findOwned(user, id);
  await Website.deleteOne({ _id: website._id });
  await AuditRun.deleteMany({ website: website._id });
}

export async function runNow(user: UserDoc, id: string) {
  const website = await findOwned(user, id);
  if (website.status === 'paused') throw new HttpError(409, 'paused', 'Resume this website to run an audit');

  const plan = await getUserPlan(user._id);
  const allowedAt = await nextManualRun(website, plan);
  if (allowedAt) {
    throw new HttpError(429, 'too_soon', 'Manual audits follow the shortest schedule of your plan. Try again later.');
  }
  const run = await enqueue({
    website: website._id,
    user: user._id,
    slot: `manual:${randomUUID()}`,
    trigger: 'manual',
    plan,
  });
  if (!run) throw new HttpError(409, 'already_running', 'An audit of this website is already in progress');
  return runView(run);
}

const PAGE_SIZE = 20;

export async function listRuns(user: UserDoc, websiteId: string, page: number) {
  const website = await findOwned(user, websiteId);
  const [runs, total] = await Promise.all([
    AuditRun.find({ website: website._id }, { report: 0, 'ai.suggestions': 0 })
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    AuditRun.countDocuments({ website: website._id }),
  ]);
  return { runs: runs.map(runView), page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total };
}

export async function getRun(user: UserDoc, id: string) {
  const run = await AuditRun.findOne({ _id: id, user: user._id });
  if (!run) throw notFound('Audit run');
  return { ...runView(run), report: run.report, ai: run.ai };
}

// ---

async function findOwned(user: UserDoc, id: string): Promise<WebsiteDoc> {
  const website = await Website.findOne({ _id: id, user: user._id });
  if (!website) throw notFound('Website');
  return website;
}

/** Would `extra` more websites exceed the plan? */
async function overLimit(user: UserDoc, plan: Plan, extra: number, status?: 'active') {
  if (plan.maxWebsites === null) return false;
  const count = await Website.countDocuments({ user: user._id, ...(status && { status }) });
  return count + extra > plan.maxWebsites;
}

const limitReached = (plan: Plan) =>
  new HttpError(
    403,
    'website_limit',
    `The ${plan.name} plan covers ${plan.maxWebsites === 1 ? '1 website' : `${plan.maxWebsites} websites`}. Upgrade to use more.`,
  );

function assertInterval(plan: Plan, minutes: number) {
  if (!(INTERVALS as readonly number[]).includes(minutes)) {
    throw new HttpError(400, 'bad_interval', 'Choose one of the listed schedules');
  }
  if (minutes < plan.minIntervalMinutes) {
    throw new HttpError(403, 'interval_not_in_plan', `The ${plan.name} plan does not include this schedule`);
  }
}

async function probe(input: string): Promise<string> {
  try {
    return await probeWebsite(input);
  } catch (err) {
    if (err instanceof AuditError) throw new HttpError(422, err.code, err.message, { url: err.message });
    throw err;
  }
}

/** When "Run now" becomes available again, or null if it already is. Failed runs don't count. */
async function nextManualRun(website: WebsiteDoc, plan: Plan): Promise<Date | null> {
  const last = await AuditRun.findOne({ website: website._id, status: { $ne: 'failed' } }, 'createdAt', {
    sort: { createdAt: -1 },
  });
  if (!last) return null;
  const at = new Date(last.createdAt.getTime() + plan.minIntervalMinutes * 60_000);
  return at > new Date() ? at : null;
}

async function latestRunView(website: WebsiteDoc) {
  const run = await AuditRun.findOne({ website: website._id }, { report: 0, 'ai.suggestions': 0 }, { sort: { createdAt: -1 } });
  return run ? runView(run) : null;
}

const websiteView = (w: WebsiteDoc) => ({
  id: w.id as string,
  name: w.name,
  url: w.url,
  intervalMinutes: w.intervalMinutes,
  status: w.status,
  pausedBy: w.pausedBy ?? null,
  nextRunAt: w.nextRunAt,
});

interface RunLike {
  _id: unknown;
  trigger: string;
  status: string;
  attempts: number;
  availableAt: Date;
  lockedUntil?: Date | null;
  overallScore?: number | null;
  error?: { code?: string | null; message?: string | null } | null;
  ai?: { status: string } | null;
  createdAt: Date;
  startedAt?: Date | null;
  finishedAt?: Date | null;
}

/** Turns queue bookkeeping into the handful of states a person cares about. */
export function runView(run: RunLike) {
  const now = new Date();
  const locked = Boolean(run.lockedUntil && run.lockedUntil > now);
  let status = run.status;
  if (status === 'queued' && locked) status = 'running';
  else if (status === 'queued' && run.attempts > 0) status = 'retrying';

  return {
    id: String(run._id),
    trigger: run.trigger,
    status,
    overallScore: run.overallScore ?? null,
    error: run.error?.message ?? null,
    aiStatus: run.ai?.status ?? 'pending',
    retryAt: !locked && run.attempts > 0 && run.availableAt > now ? run.availableAt : null,
    createdAt: run.createdAt,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
  };
}
