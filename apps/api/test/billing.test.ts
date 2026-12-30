import request from 'supertest';
import Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { InvalidSignature, type GatewaySubscription } from '../src/billing/gateway.js';
import { mockGateway } from '../src/billing/index.js';
import { StripeGateway } from '../src/billing/stripeGateway.js';
import { handleWebhook, syncSubscription } from '../src/billing/webhooks.js';
import { AuditRun } from '../src/models/AuditRun.js';
import { Subscription } from '../src/models/Subscription.js';
import { WebhookEvent } from '../src/models/WebhookEvent.js';
import { Website } from '../src/models/Website.js';
import { addWebsites, app, type Client, signUp, subscribe } from './helpers.js';

const planOf = async (client: Client) => (await client.get('/api/billing')).body.billing;
const activeSites = () => Website.find({ status: 'active' }).sort({ createdAt: 1 });

describe('mock checkout', () => {
  it('activates the plan through the webhook', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    expect((await planOf(client)).plan.id).toBe('pro');
    expect(await WebhookEvent.countDocuments({ processedAt: { $ne: null } })).toBe(2);
  });

  it('keeps the user on Free when the card is declined', async () => {
    const { client } = await signUp();
    const { body } = await client.post('/api/billing/plan').send({ plan: 'pro' });
    const id = body.url.split('/').pop();
    const pay = client.post(`/api/billing/mock/checkouts/${id}/pay`);
    await pay.send({ cardNumber: '4000 0000 0000 0002' }).expect(402);
    expect((await planOf(client)).plan.id).toBe('free');
  });

  it("can't be paid by someone else", async () => {
    const { client } = await signUp();
    const { body } = await client.post('/api/billing/plan').send({ plan: 'pro' });
    const other = await signUp('other@example.com');
    const id = body.url.split('/').pop();
    await other.client
      .post(`/api/billing/mock/checkouts/${id}/pay`)
      .send({ cardNumber: '4242424242424242' })
      .expect(404);
  });
});

describe('subscription changes', () => {
  it('pauses all but the oldest website on a downgrade, and resumes them on an upgrade', async () => {
    const { client, userId } = await signUp();
    await subscribe(client, 'business');
    const sites = await addWebsites(userId, 40, { intervalMinutes: 15 });
    await Website.updateOne({ _id: sites[5]!._id }, { status: 'paused', pausedBy: 'user' });

    await client.post('/api/billing/cancel').send({ when: 'now' }).expect(204);
    const left = await activeSites();
    expect(left.map((w) => w.id)).toEqual([sites[0]!.id]);
    expect(left[0]!.intervalMinutes).toBe(24 * 60);
    expect(await Website.countDocuments()).toBe(40);

    await subscribe(client, 'pro');
    expect(await activeSites()).toHaveLength(10);
    // The user's own pause is respected.
    expect((await Website.findById(sites[5]!._id))!.status).toBe('paused');
  });

  it('keeps the plan until the period ends when asked to', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    await client.post('/api/billing/cancel').send({ when: 'period_end' }).expect(204);
    expect(await planOf(client)).toMatchObject({ plan: { id: 'pro' }, cancelAtPeriodEnd: true });
    await client.post('/api/billing/mock/simulate').send({ event: 'period_end' }).expect(204);
    expect((await planOf(client)).plan.id).toBe('free');
  });

  it('marks a failed payment as past due without taking the plan away', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    await client.post('/api/billing/mock/simulate').send({ event: 'payment_failed' }).expect(204);
    expect(await planOf(client)).toMatchObject({ plan: { id: 'pro' }, status: 'past_due' });
  });

  it('adds AI suggestions to an existing report after an upgrade', async () => {
    const { client, userId } = await signUp();
    const [site] = await addWebsites(userId, 1);
    const run = await AuditRun.create({
      website: site!._id,
      user: userId,
      runKey: 'old',
      trigger: 'schedule',
      status: 'succeeded',
      active: false,
      availableAt: new Date(),
      rank: new Date(),
      ai: { status: 'not_in_plan' },
    });
    await subscribe(client, 'pro');
    expect(await AuditRun.findById(run._id)).toMatchObject({ status: 'analysing', active: true });
  });
});

describe('webhooks', () => {
  const post = (body: string, signature: string) =>
    request(app)
      .post('/api/webhooks/mock')
      .set('mock-signature', signature)
      .set('content-type', 'application/json')
      .send(body);

  it('rejects forged, altered and old requests', async () => {
    const body = JSON.stringify({ id: 'evt_1', type: 'subscription.updated', subscriptionId: 'x' });
    await post(body, 't=1,v1=00').expect(400);
    await post(`${body} `, mockGateway.sign(body)).expect(400);
    await post(body, mockGateway.sign(body, Math.floor(Date.now() / 1000) - 3600)).expect(400);
    expect(await WebhookEvent.countDocuments()).toBe(0);
  });

  it('processes a redelivered event once', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    const { subscriptionId } = (await Subscription.findOne())!;
    const body = JSON.stringify({ id: 'evt_same', type: 'subscription.updated', subscriptionId });
    const read = vi.spyOn(mockGateway, 'getSubscription');
    await post(body, mockGateway.sign(body)).expect(200);
    await post(body, mockGateway.sign(body)).expect(200);
    expect(read).toHaveBeenCalledTimes(1);
    read.mockRestore();
  });

  it('finishes an event whose first delivery crashed', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    const { subscriptionId } = (await Subscription.findOne())!;
    const body = JSON.stringify({ id: 'evt_crash', type: 'subscription.updated', subscriptionId });
    const read = vi.spyOn(mockGateway, 'getSubscription').mockRejectedValueOnce(new Error('gateway down'));
    await post(body, mockGateway.sign(body)).expect(500);
    await post(body, mockGateway.sign(body)).expect(200);
    expect((await WebhookEvent.findOne({ eventId: 'evt_crash' }))!.processedAt).not.toBeNull();
    read.mockRestore();
  });

  it('does not let a slow, older read overwrite a newer one', async () => {
    const { client } = await signUp();
    await subscribe(client, 'pro');
    const { subscriptionId } = (await Subscription.findOne())!;
    const stale = await mockGateway.getSubscription(subscriptionId!);
    let finishSlowRead = (_: GatewaySubscription) => {};
    const read = vi
      .spyOn(mockGateway, 'getSubscription')
      .mockReturnValueOnce(new Promise((resolve) => (finishSlowRead = resolve)));

    const slow = syncSubscription(mockGateway, subscriptionId!);
    await new Promise((r) => setTimeout(r, 5));
    await client.post('/api/billing/plan').send({ plan: 'business' }).expect(200);
    finishSlowRead(stale);
    await slow;
    expect((await planOf(client)).plan.id).toBe('business');
    read.mockRestore();
  });
});

describe('Stripe gateway', () => {
  const secret = 'whsec_test';
  const stripe = new Stripe('sk_test_x');
  const stripeGateway = new StripeGateway(stripe, secret);
  const signed = (event: object) => {
    const payload = JSON.stringify(event);
    return {
      body: Buffer.from(payload),
      headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) },
    };
  };
  const remote = (userId: string, overrides: object = {}) => ({
    id: 'sub_1',
    status: 'active',
    created: 1_700_000_000,
    customer: 'cus_1',
    cancel_at_period_end: false,
    metadata: { userId },
    items: { data: [{ current_period_end: 1_900_000_000, price: { lookup_key: 'flowpilot_pro_monthly' } }] },
    ...overrides,
  });

  it('rejects a bad signature', () => {
    const { body } = signed({ id: 'evt_1' });
    expect(() => stripeGateway.verifyWebhook(body, { 'stripe-signature': 't=1,v1=bad' })).toThrow(InvalidSignature);
    expect(() => stripeGateway.verifyWebhook(body, {})).toThrow(InvalidSignature);
  });

  it('syncs purchase, plan change, failed payment and cancellation', async () => {
    const { userId } = await signUp();
    const retrieve = vi.spyOn(stripe.subscriptions, 'retrieve');
    const deliver = async (id: string, type: string, object: object, state: object) => {
      retrieve.mockResolvedValue(remote(userId, state) as never);
      const { body, headers } = signed({ id, object: 'event', type, data: { object } });
      await handleWebhook(stripeGateway, body, headers);
      return Subscription.findOne({ user: userId });
    };
    const business = { items: { data: [{ current_period_end: 1, price: { lookup_key: 'flowpilot_business_monthly' } }] } };
    const invoice = { parent: { subscription_details: { subscription: 'sub_1' } } };

    expect(await deliver('e1', 'checkout.session.completed', { subscription: 'sub_1' }, {})).toMatchObject({
      plan: 'pro',
      status: 'active',
      customerId: 'cus_1',
    });
    expect(await deliver('e2', 'customer.subscription.updated', { id: 'sub_1' }, business)).toMatchObject({
      plan: 'business',
    });
    expect(await deliver('e3', 'invoice.payment_failed', invoice, { status: 'past_due' })).toMatchObject({
      status: 'past_due',
    });
    expect(await deliver('e4', 'customer.subscription.deleted', { id: 'sub_1' }, { status: 'canceled' })).toMatchObject({
      status: 'canceled',
    });
  });
});
