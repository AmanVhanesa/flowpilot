import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditRun } from '../src/models/AuditRun.js';
import { Website } from '../src/models/Website.js';
import { addWebsites, DAY, goodSite, signUp, startSite, subscribe } from './helpers.js';

let site: Awaited<ReturnType<typeof startSite>>;
beforeAll(async () => {
  site = await startSite(goodSite);
});
afterAll(() => site.close());

describe('adding a website', () => {
  it('saves a live site and queues its first audit without running it', async () => {
    const { client } = await signUp();
    const res = await client.post('/api/websites').send({ url: site.url, intervalMinutes: DAY }).expect(201);
    expect(res.body.website).toMatchObject({ status: 'active', latestRun: { status: 'queued' } });
    const saved = await Website.findOne();
    expect(saved!.nextRunAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  });

  it('rejects a domain that does not exist', async () => {
    const { client } = await signUp();
    // .invalid is reserved and guaranteed never to resolve.
    const res = await client.post('/api/websites').send({ url: 'https://shop.invalid', intervalMinutes: DAY });
    expect(res.status).toBe(422);
    expect(res.body.error.fields.url).toMatch(/shop\.invalid/);
    expect(await Website.countDocuments()).toBe(0);
  });

  it('rejects a site that only serves errors', async () => {
    const { client } = await signUp();
    await client.post('/api/websites').send({ url: `${site.url}gone`, intervalMinutes: DAY }).expect(422);
  });
});

describe('plan limits on the server', () => {
  it('does not let a Free user pick an hourly schedule', async () => {
    const { client, userId } = await signUp();
    const res = await client.post('/api/websites').send({ url: site.url, intervalMinutes: 60 }).expect(403);
    expect(res.body.error.code).toBe('interval_not_in_plan');

    const [website] = await addWebsites(userId, 1);
    await client.patch(`/api/websites/${website!.id}`).send({ intervalMinutes: 60 }).expect(403);
  });

  it('holds the website limit under parallel requests', async () => {
    const { client } = await signUp();
    const add = (path: string) => client.post('/api/websites').send({ url: site.url + path, intervalMinutes: DAY });
    await Promise.all([add(''), add('about'), add('?a=1')]);
    expect(await Website.countDocuments()).toBeLessThanOrEqual(1);
  });

  it('does not let a Free user resume a second website', async () => {
    const { client, userId } = await signUp();
    const [, second] = await addWebsites(userId, 2);
    await Website.updateOne({ _id: second!._id }, { status: 'paused', pausedBy: 'plan' });
    await client.patch(`/api/websites/${second!.id}`).send({ status: 'active' }).expect(403);
    expect(await Website.findById(second!._id)).toMatchObject({ status: 'paused', pausedBy: 'plan' });
  });

  it('limits manual audits to one at a time and to the pace of the plan', async () => {
    const { client, userId } = await signUp();
    await subscribe(client, 'pro');
    const [website] = await addWebsites(userId, 1);
    const run = () => client.post(`/api/websites/${website!.id}/runs`);
    const statuses = (await Promise.all([run(), run()])).map((r) => r.status);
    expect(statuses.filter((s) => s === 202)).toHaveLength(1);
    await AuditRun.updateMany({}, { active: false, status: 'succeeded' });
    await run().expect(429);
    await AuditRun.updateMany({}, { status: 'failed' });
    await run().expect(202);
  });
});

it("hides other people's websites and runs", async () => {
  const owner = await signUp();
  const [website] = await addWebsites(owner.userId, 1);
  const { body } = await owner.client.post(`/api/websites/${website!.id}/runs`).expect(202);
  const { client } = await signUp('other@example.com');
  await client.get(`/api/websites/${website!.id}`).expect(404);
  await client.patch(`/api/websites/${website!.id}`).send({ name: 'Mine' }).expect(404);
  await client.delete(`/api/websites/${website!.id}`).expect(404);
  await client.get(`/api/runs/${body.run.id}`).expect(404);
  await client.get('/api/websites/not-an-id').expect(404);
});
