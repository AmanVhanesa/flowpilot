import { Router } from 'express';
import { z } from 'zod';
import { objectId, page } from './params.js';
import { requireAuth } from '../middleware/auth.js';
import { probeLimit } from '../middleware/rateLimit.js';
import * as websites from '../services/websites.js';

const name = z.string().trim().max(80, 'Use at most 80 characters');
const createBody = z.object({
  url: z.string().trim().min(1, 'Enter a website address').max(500),
  name: name.optional(),
  intervalMinutes: z.number().int(),
});
const updateBody = z.object({
  name: name.min(1, 'Enter a name').optional(),
  intervalMinutes: z.number().int().optional(),
  status: z.enum(['active', 'paused']).optional(),
});

export const websiteRoutes = Router();
websiteRoutes.use(requireAuth);

websiteRoutes.get('/websites', async (_req, res) => {
  res.json({ websites: await websites.listWebsites(res.locals.user) });
});

websiteRoutes.post('/websites', probeLimit, async (req, res) => {
  const website = await websites.createWebsite(res.locals.user, createBody.parse(req.body));
  res.status(201).json({ website });
});

websiteRoutes.get('/websites/:id', async (req, res) => {
  res.json({ website: await websites.getWebsite(res.locals.user, objectId(req.params.id)) });
});

websiteRoutes.patch('/websites/:id', async (req, res) => {
  const website = await websites.updateWebsite(res.locals.user, objectId(req.params.id), updateBody.parse(req.body));
  res.json({ website });
});

websiteRoutes.delete('/websites/:id', async (req, res) => {
  await websites.deleteWebsite(res.locals.user, objectId(req.params.id));
  res.status(204).end();
});

websiteRoutes.get('/websites/:id/runs', async (req, res) => {
  res.json(await websites.listRuns(res.locals.user, objectId(req.params.id), page(req.query.page)));
});

websiteRoutes.post('/websites/:id/runs', async (req, res) => {
  // 202: the audit is only queued here. A worker does it.
  res.status(202).json({ run: await websites.runNow(res.locals.user, objectId(req.params.id)) });
});

websiteRoutes.get('/runs/:id', async (req, res) => {
  res.json({ run: await websites.getRun(res.locals.user, objectId(req.params.id)) });
});
