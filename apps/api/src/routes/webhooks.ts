import { raw, Router } from 'express';
import { InvalidSignature } from '../billing/gateway.js';
import { gateway } from '../billing/index.js';
import { handleWebhook } from '../billing/webhooks.js';
import { HttpError, notFound } from '../lib/errors.js';

/** Mounted before express.json(): signatures are computed over the exact bytes received. */
export const webhookRoutes = Router();

webhookRoutes.post('/:provider', raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
  if (req.params.provider !== gateway.name) throw notFound('Webhook endpoint');
  try {
    await handleWebhook(gateway, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers);
  } catch (err) {
    if (err instanceof InvalidSignature) throw new HttpError(400, 'bad_signature', 'Invalid webhook signature');
    throw err;
  }
  res.json({ received: true });
});
