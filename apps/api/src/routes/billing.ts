import { Router } from 'express';
import { z } from 'zod';
import { gateway, mockGateway } from '../billing/index.js';
import { notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import * as billing from '../services/billing.js';
import { objectId } from './params.js';

const planBody = z.object({ plan: z.enum(['pro', 'business']) });
const cancelBody = z.object({ when: z.enum(['now', 'period_end']) });
const payBody = z.object({ cardNumber: z.string().transform((v) => v.replace(/\D/g, '')) });
const simulateBody = z.object({ event: z.enum(['payment_failed', 'payment_recovered', 'period_end']) });

export const billingRoutes = Router();
billingRoutes.use(requireAuth);

billingRoutes.get('/', async (_req, res) => {
  res.json({ billing: await billing.getBilling(res.locals.user) });
});

billingRoutes.post('/plan', async (req, res) => {
  res.json(await billing.choosePlan(res.locals.user, planBody.parse(req.body).plan));
});

billingRoutes.post('/cancel', async (req, res) => {
  await billing.cancelSubscription(res.locals.user, cancelBody.parse(req.body).when);
  res.status(204).end();
});

billingRoutes.post('/resume', async (_req, res) => {
  await billing.resumeSubscription(res.locals.user);
  res.status(204).end();
});

// The rest only exists while the mock gateway is in use.
billingRoutes.use('/mock', (_req, _res, next) => {
  if (gateway.name !== 'mock') throw notFound('Mock gateway');
  next();
});

billingRoutes.get('/mock/checkouts/:id', async (req, res) => {
  const checkout = await mockGateway.getCheckout(objectId(req.params.id), res.locals.user.id as string);
  res.json({ checkout });
});

billingRoutes.post('/mock/checkouts/:id/pay', async (req, res) => {
  await billing.payMockCheckout(res.locals.user, objectId(req.params.id), payBody.parse(req.body).cardNumber);
  res.status(204).end();
});

billingRoutes.post('/mock/simulate', async (req, res) => {
  await billing.simulateMockEvent(res.locals.user, simulateBody.parse(req.body).event);
  res.status(204).end();
});
