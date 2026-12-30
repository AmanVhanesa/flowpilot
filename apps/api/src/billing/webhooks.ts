import type { IncomingHttpHeaders } from 'node:http';
import { isDuplicateKey } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { Subscription } from '../models/Subscription.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { alertPaymentFailed } from '../services/alerts.js';
import { enforcePlan } from '../services/plans.js';
import type { PaymentGateway } from './gateway.js';

/**
 * One path for every event of every gateway. If anything below throws, the
 * event stays unprocessed, the gateway gets a 500 and will deliver it again.
 */
export async function handleWebhook(gateway: PaymentGateway, rawBody: Buffer, headers: IncomingHttpHeaders) {
  const event = gateway.verifyWebhook(rawBody, headers);
  const key = { provider: gateway.name, eventId: event.id };

  try {
    await WebhookEvent.create({ ...key, type: event.type });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const seen = await WebhookEvent.findOne(key);
    if (seen?.processedAt) return;
    // Seen but never finished. Everything below is safe to repeat.
  }

  if (event.subscriptionId) {
    const userId = await syncSubscription(gateway, event.subscriptionId);
    if (userId && event.paymentFailed) await alertPaymentFailed(userId);
  }
  await WebhookEvent.updateOne(key, { processedAt: new Date() });
  logger.info({ event: event.type, id: event.id }, 'webhook processed');
}

/**
 * Copies the gateway's current state into our database. The event is only a
 * hint that something changed: its payload is ignored, because events can
 * arrive late or out of order while a fresh read cannot.
 */
export async function syncSubscription(gateway: PaymentGateway, subscriptionId: string): Promise<string | null> {
  const readAt = new Date();
  const remote = await gateway.getSubscription(subscriptionId);
  if (remote.status === 'incomplete') return null;

  const local = await Subscription.findOne({ user: remote.userId });
  const isOther = local?.subscriptionId && local.subscriptionId !== remote.id && local.status !== 'canceled';
  if (isOther && local.provider === gateway.name) {
    // News about an old subscription must not touch the current one.
    if (remote.status === 'canceled') return null;

    // Two live subscriptions, e.g. checkout completed in two tabs. Keep the newer, stop billing the other.
    const current = await gateway.getSubscription(local.subscriptionId!);
    if (current.status !== 'canceled' && current.createdAt > remote.createdAt) {
      await gateway.cancel(remote.id, 'now');
      return null;
    }
    if (current.status !== 'canceled') await gateway.cancel(current.id, 'now');
  }

  try {
    await Subscription.updateOne(
      { user: remote.userId, $or: [{ syncedAt: null }, { syncedAt: { $lte: readAt } }] },
      {
        provider: gateway.name,
        customerId: remote.customerId,
        subscriptionId: remote.id,
        plan: remote.plan,
        status: remote.status,
        currentPeriodEnd: remote.currentPeriodEnd,
        cancelAtPeriodEnd: remote.cancelAtPeriodEnd,
        syncedAt: readAt,
      },
      { upsert: true },
    );
  } catch (err) {
    // No match and the user already has a row: a newer read got there first.
    if (!isDuplicateKey(err)) throw err;
  }

  await enforcePlan(remote.userId);
  return remote.userId;
}
