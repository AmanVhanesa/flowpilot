import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { z } from 'zod';
import { config } from '../config.js';
import { hmac, safeEqual } from '../lib/crypto.js';
import { notFound } from '../lib/errors.js';
import { MockSubscription } from '../models/MockSubscription.js';
import {
  type GatewayEvent,
  type GatewaySubscription,
  InvalidSignature,
  type PaidPlan,
  PaymentDeclined,
  type PaymentGateway,
} from './gateway.js';

const PERIOD_MS = 30 * 24 * 60 * 60_000;
const SIGNATURE_MAX_AGE_S = 5 * 60;

/** Same numbers as Stripe's test cards. */
export const MOCK_CARDS = { success: '4242424242424242', declined: '4000000000000002' };

const eventSchema = z.object({ id: z.string(), type: z.string(), subscriptionId: z.string() });

type EventType =
  | 'subscription.created'
  | 'subscription.updated'
  | 'subscription.canceled'
  | 'payment.succeeded'
  | 'payment.failed';

type Deliver = (rawBody: Buffer, headers: IncomingHttpHeaders) => Promise<void>;

/**
 * A payment gateway in a box. It keeps its own subscriptions and tells the app
 * about changes only through signed webhooks, so the app runs the same sync
 * code as it does with Stripe.
 */
export class MockGateway implements PaymentGateway {
  readonly name = 'mock';

  constructor(
    private secret: string,
    private deliver: Deliver,
  ) {}

  async createCheckout({ userId, plan }: { userId: string; plan: PaidPlan }) {
    const sub = await MockSubscription.create({ user: userId, plan });
    return { url: `${config.WEB_ORIGIN}/checkout/${sub.id}` };
  }

  /** What the fake checkout page shows. */
  async getCheckout(id: string, userId: string) {
    const sub = await MockSubscription.findOne({ _id: id, user: userId, status: 'incomplete' });
    if (!sub) throw notFound('Checkout');
    return { id: sub.id as string, plan: sub.plan };
  }

  async pay(id: string, userId: string, cardNumber: string) {
    await this.getCheckout(id, userId);
    if (cardNumber === MOCK_CARDS.declined) {
      await this.emit('payment.failed', id);
      throw new PaymentDeclined('Your card was declined. Try another card.');
    }
    if (cardNumber !== MOCK_CARDS.success) {
      throw new PaymentDeclined('This is a test checkout. Use one of the test cards shown on this page.');
    }
    // The status filter makes a double click pay once.
    const paid = await MockSubscription.updateOne(
      { _id: id, status: 'incomplete' },
      { status: 'active', currentPeriodEnd: new Date(Date.now() + PERIOD_MS) },
    );
    if (paid.modifiedCount === 0) return;
    await this.emit('subscription.created', id);
    await this.emit('payment.succeeded', id);
  }

  async changePlan(id: string, plan: PaidPlan) {
    await MockSubscription.updateOne({ _id: id }, { plan, cancelAtPeriodEnd: false });
    await this.emit('subscription.updated', id);
  }

  async cancel(id: string, when: 'now' | 'period_end') {
    if (when === 'now') {
      await MockSubscription.updateOne({ _id: id }, { status: 'canceled', cancelAtPeriodEnd: false });
      await this.emit('subscription.canceled', id);
    } else {
      await MockSubscription.updateOne({ _id: id }, { cancelAtPeriodEnd: true });
      await this.emit('subscription.updated', id);
    }
  }

  async resume(id: string) {
    await MockSubscription.updateOne({ _id: id }, { cancelAtPeriodEnd: false });
    await this.emit('subscription.updated', id);
  }

  /** Things that happen on the gateway's side in real life. Triggered from the billing page. */
  async simulate(id: string, event: 'payment_failed' | 'payment_recovered' | 'period_end') {
    if (event === 'payment_failed') {
      await MockSubscription.updateOne({ _id: id, status: 'active' }, { status: 'past_due' });
      await this.emit('payment.failed', id);
    } else if (event === 'payment_recovered') {
      await MockSubscription.updateOne({ _id: id, status: 'past_due' }, { status: 'active' });
      await this.emit('payment.succeeded', id);
    } else {
      await this.endPeriod(id);
    }
  }

  /** Renews or ends subscriptions whose period is over. Called by the scheduler. */
  async runRenewals(now = new Date()) {
    const due = await MockSubscription.find({ status: { $in: ['active', 'past_due'] }, currentPeriodEnd: { $lte: now } });
    for (const sub of due) await this.endPeriod(sub.id as string);
  }

  private async endPeriod(id: string) {
    const sub = await MockSubscription.findById(id);
    if (!sub) return;
    // A payment that is still failing at the end of the period ends the subscription.
    if (sub.cancelAtPeriodEnd || sub.status === 'past_due') return this.cancel(id, 'now');
    sub.currentPeriodEnd = new Date(Date.now() + PERIOD_MS);
    await sub.save();
    await this.emit('payment.succeeded', id);
  }

  async getSubscription(id: string): Promise<GatewaySubscription> {
    const sub = await MockSubscription.findById(id);
    if (!sub) throw new Error(`Mock subscription ${id} does not exist`);
    return {
      id,
      userId: sub.user,
      customerId: null,
      plan: sub.plan,
      status: sub.status,
      createdAt: sub.createdAt,
      currentPeriodEnd: sub.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    };
  }

  sign(rawBody: Buffer | string, timestamp = Math.floor(Date.now() / 1000)): string {
    return `t=${timestamp},v1=${hmac(this.secret, `${timestamp}.${rawBody}`)}`;
  }

  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): GatewayEvent {
    const match = /^t=(\d+),v1=([0-9a-f]+)$/.exec(String(headers['mock-signature'] ?? ''));
    if (!match) throw new InvalidSignature();
    const timestamp = Number(match[1]);
    const expected = hmac(this.secret, `${timestamp}.${rawBody}`);
    const fresh = Math.abs(Date.now() / 1000 - timestamp) <= SIGNATURE_MAX_AGE_S;
    if (!fresh || !safeEqual(expected, match[2]!)) throw new InvalidSignature();

    const event = eventSchema.parse(JSON.parse(rawBody.toString()));
    return { ...event, paymentFailed: event.type === 'payment.failed' };
  }

  private async emit(type: EventType, subscriptionId: string) {
    const body = Buffer.from(JSON.stringify({ id: `evt_${randomUUID()}`, type, subscriptionId }));
    await this.deliver(body, { 'mock-signature': this.sign(body) });
  }
}
