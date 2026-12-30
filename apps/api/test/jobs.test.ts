import { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as analyse from '../src/ai/analyse.js';
import * as mailer from '../src/email/send.js';
import { claimNext, enqueue, LEASE_MS, release } from '../src/jobs/queue.js';
import { nextSlot, scheduleWebsite, tick } from '../src/jobs/scheduler.js';
import { PLANS } from '../src/lib/plans.js';
import { TransientError } from '../src/lib/retry.js';
import { AuditRun } from '../src/models/AuditRun.js';
import { User } from '../src/models/User.js';
import { Website } from '../src/models/Website.js';
import { addWebsites, goodSite, signUp, startSite, subscribe, workOnce } from './helpers.js';

const past = () => new Date(Date.now() - 1000);
/** Skips the backoff wait. */
const makeDue = () => AuditRun.updateMany({ active: true }, { availableAt: past() });

let site: Awaited<ReturnType<typeof startSite>>;
let handler = goodSite;
beforeEach(async () => {
  handler = goodSite;
  site = await startSite((req, res) => handler(req, res));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await site.close();
});

async function dueWebsite(plan?: 'pro' | 'business') {
  const { client, userId } = await signUp();
  if (plan) await subscribe(client, plan);
  const [website] = await addWebsites(userId, 1, { url: site.url, nextRunAt: past() });
  return { client, userId, website: website! };
}

describe('scheduler', () => {
  it('keeps the rhythm and skips slots missed during downtime', () => {
    const at = (time: string) => new Date(`2030-01-01T${time}:00Z`);
    expect(nextSlot(at('10:00'), 60, at('10:00'))).toEqual(at('11:00'));
    expect(nextSlot(at('10:00'), 60, at('13:20'))).toEqual(at('14:00'));
  });

  it('creates one run per slot, however often it is repeated', async () => {
    const { website } = await dueWebsite();
    await Promise.all([tick(), tick(), tick()]);
    // As if we crashed after queueing, before moving the website to its next slot.
    await AuditRun.updateMany({}, { active: false, status: 'succeeded' });
    await Website.updateOne({ _id: website._id }, { nextRunAt: website.nextRunAt });
    await scheduleWebsite((await Website.findById(website._id))!);
    expect(await AuditRun.countDocuments()).toBe(1);
  });

  it('applies the plan minimum even to an outdated interval', async () => {
    const { website } = await dueWebsite();
    await Website.updateOne({ _id: website._id }, { intervalMinutes: 15 });
    await tick();
    const { nextRunAt } = (await Website.findById(website._id))!;
    expect(nextRunAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  });

  it('skips paused websites and disabled accounts', async () => {
    const { userId, website } = await dueWebsite();
    await User.updateOne({ _id: userId }, { disabledAt: new Date() });
    await tick();
    await User.updateOne({ _id: userId }, { disabledAt: null });
    await Website.updateOne({ _id: website._id }, { status: 'paused', nextRunAt: past() });
    await tick();
    expect(await AuditRun.countDocuments()).toBe(0);
  });
});

describe('queue', () => {
  it('gives a run to one worker only', async () => {
    await dueWebsite();
    await tick();
    const claims = await Promise.all([claimNext(), claimNext(), claimNext()]);
    expect(claims.filter(Boolean)).toHaveLength(1);
  });

  it('hands a dead worker’s run to the next, and ignores the first if it wakes up', async () => {
    await dueWebsite();
    await tick();
    const first = (await claimNext())!;
    const second = (await claimNext(new Date(Date.now() + LEASE_MS + 1000)))!;
    expect(second.id).toBe(first.id);
    expect(await release(first, { status: 'failed' })).toBe(false);
    expect(await release(second, { status: 'succeeded' })).toBe(true);
    expect((await AuditRun.findOne())!.status).toBe('succeeded');
  });

  it('serves Business first, but not forever', async () => {
    const { userId } = await signUp();
    const [a, b, c] = await addWebsites(userId, 3);
    const add = (w: typeof a, plan: 'free' | 'business') =>
      enqueue({ website: w!._id, user: new Types.ObjectId(userId), slot: 's', trigger: 'schedule', plan: PLANS[plan] });
    const waitingLong = await add(a, 'free');
    const justAdded = await add(b, 'free');
    const business = await add(c, 'business');
    await AuditRun.updateOne({ _id: waitingLong!._id }, { rank: new Date(Date.now() - 20 * 60_000) });

    const order = [await claimNext(), await claimNext(), await claimNext()].map((r) => r!.id);
    expect(order).toEqual([waitingLong!.id, business!.id, justAdded!.id]);
  });
});

describe('processing a run', () => {
  it('saves a report and stops there on Free', async () => {
    await dueWebsite();
    await tick();
    await workOnce();
    const run = (await AuditRun.findOne())!;
    expect(run).toMatchObject({ status: 'succeeded', active: false, ai: { status: 'not_in_plan' } });
    expect(run.report.pages).toHaveLength(2);
    expect(run.report.links.broken).toEqual([{ url: `${site.url}gone`, status: 404 }]);
    expect(site.hits).not.toContain('/private/x');
  });

  it('adds suggestions on Pro without crawling again when the AI step is retried', async () => {
    const { client, website } = await dueWebsite('pro');
    await tick();
    await workOnce();
    const crawled = site.hits.length;

    vi.spyOn(analyse, 'analyseReport').mockRejectedValueOnce(new TransientError('rate limited', 90_000));
    await workOnce();
    const waiting = (await AuditRun.findOne())!;
    expect(waiting.status).toBe('analysing');
    expect(waiting.availableAt.getTime()).toBeGreaterThan(Date.now() + 80_000);

    await makeDue();
    await workOnce();
    const { body } = await client.get(`/api/websites/${website.id}/runs`);
    const { body: detail } = await client.get(`/api/runs/${body.runs[0].id}`);
    expect(detail.run).toMatchObject({ status: 'succeeded', ai: { status: 'done' } });
    expect(detail.run.ai.suggestions.length).toBeGreaterThan(0);
    expect(site.hits).toHaveLength(crawled);
  });

  it('keeps the report when the AI gives up', async () => {
    await dueWebsite('pro');
    await tick();
    await workOnce();
    vi.spyOn(analyse, 'analyseReport').mockRejectedValue(new Error('bad key'));
    await workOnce();
    expect(await AuditRun.findOne()).toMatchObject({ status: 'succeeded', active: false, ai: { status: 'failed' } });
  });

  it('retries a server error with backoff, then fails with a reason and one email', async () => {
    const send = vi.spyOn(mailer, 'sendEmail');
    handler = (_req, res) => void res.writeHead(503).end();
    await dueWebsite();
    await tick();
    for (let attempt = 1; attempt <= 3; attempt++) {
      await makeDue();
      await workOnce();
      const run = (await AuditRun.findOne())!;
      expect(run.active).toBe(attempt < 3);
    }
    const run = (await AuditRun.findOne())!;
    expect(run.status).toBe('failed');
    expect(run.error!.message).toMatch(/503/);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('fails at once when the site blocks the crawler', async () => {
    handler = (req, res) => void res.writeHead(req.url === '/' ? 403 : 404).end();
    await dueWebsite();
    await tick();
    await workOnce();
    expect(await AuditRun.findOne()).toMatchObject({ status: 'failed', error: { code: 'blocked' } });
  });

  it('respects robots.txt', async () => {
    handler = (_req, res) => void res.end('User-agent: FlowPilotBot\nDisallow: /');
    await dueWebsite();
    await tick();
    await workOnce();
    expect(await AuditRun.findOne()).toMatchObject({ status: 'failed', error: { code: 'robots_disallowed' } });
    expect(site.hits).toEqual(['/robots.txt']);
  });
});
