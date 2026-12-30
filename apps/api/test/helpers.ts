import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { MOCK_CARDS } from '../src/billing/mockGateway.js';
import type { PaidPlan } from '../src/billing/gateway.js';
import { claimNext } from '../src/jobs/queue.js';
import { processRun } from '../src/jobs/processRun.js';
import { User } from '../src/models/User.js';
import { Website } from '../src/models/Website.js';

export const app = createApp();
export const PASSWORD = 'correct horse battery';
export const DAY = 24 * 60;

export type Client = ReturnType<typeof request.agent>;

export async function signUp(email = 'user@example.com') {
  const client = request.agent(app);
  const res = await client.post('/api/auth/signup').send({ name: 'Test', email, password: PASSWORD }).expect(201);
  return { client, userId: res.body.user.id as string };
}

export async function subscribe(client: Client, plan: PaidPlan) {
  const { body } = await client.post('/api/billing/plan').send({ plan }).expect(200);
  if (!body.url) return;
  const id = body.url.split('/').pop();
  await client.post(`/api/billing/mock/checkouts/${id}/pay`).send({ cardNumber: MOCK_CARDS.success }).expect(204);
}

/** Inserts websites directly, skipping the live probe. */
export async function addWebsites(userId: string, count: number, overrides: Record<string, unknown> = {}) {
  const start = Date.now() - 1_000_000;
  return Website.insertMany(
    Array.from({ length: count }, (_, i) => ({
      user: userId,
      name: `Site ${i}`,
      url: `https://site-${i}.example.com/`,
      intervalMinutes: DAY,
      nextRunAt: new Date(Date.now() + 3_600_000),
      createdAt: new Date(start + i * 1000),
      ...overrides,
    })),
  );
}

export async function makeAdmin(email: string) {
  await User.updateOne({ email }, { role: 'admin' });
}

/** Does what one worker poll would do. */
export async function workOnce(now = new Date()) {
  const run = await claimNext(now);
  if (run) await processRun(run);
  return run;
}

export const GOOD_PAGE = `<!doctype html><html lang="en"><head>
  <title>A perfectly reasonable page title</title>
  <meta name="description" content="What this page is about.">
  <meta name="viewport" content="width=device-width">
  <link rel="canonical" href="/">
  <script type="application/ld+json">{"@type":"Organization"}</script>
</head><body><h1>Hello</h1><p>${'word '.repeat(200)}</p>
<a href="/about">About</a><a href="/gone">Gone</a><a href="/private/x">Private</a><a href="https://elsewhere.example">Out</a>
</body></html>`;

export async function startSite(handler: RequestListener) {
  const hits: string[] = [];
  const server = createServer((req, res) => {
    hits.push(req.url!);
    handler(req, res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    hits,
    close: () => new Promise((done) => server.close(done)),
  };
}

export const goodSite: RequestListener = (req, res) => {
  if (req.url === '/robots.txt') return void res.end('User-agent: *\nDisallow: /private/');
  if (req.url === '/' || req.url === '/about') {
    res.setHeader('content-type', 'text/html');
    return void res.end(GOOD_PAGE);
  }
  res.statusCode = 404;
  res.end();
};
