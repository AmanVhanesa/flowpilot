import Stripe from 'stripe';
import { config } from '../config.js';
import {
  type GatewayEvent,
  type GatewaySubscription,
  InvalidSignature,
  type PaidPlan,
  PaymentDeclined,
  type PaymentGateway,
} from './gateway.js';

/** Prices are looked up by key, so no price IDs have to be copied into the environment. */
export const LOOKUP_KEYS: Record<PaidPlan, string> = {
  pro: 'flowpilot_pro_monthly',
  business: 'flowpilot_business_monthly',
};

const STATUS: Record<string, GatewaySubscription['status']> = {
  incomplete: 'incomplete',
  trialing: 'active',
  active: 'active',
  past_due: 'past_due',
  unpaid: 'canceled',
  paused: 'canceled',
  canceled: 'canceled',
  incomplete_expired: 'canceled',
};

export class StripeGateway implements PaymentGateway {
  readonly name = 'stripe';
  private prices = new Map<PaidPlan, string>();

  constructor(
    private stripe: Stripe,
    private webhookSecret: string,
  ) {}

  async createCheckout({ userId, email, customerId, plan }: Parameters<PaymentGateway['createCheckout']>[0]) {
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: await this.priceFor(plan), quantity: 1 }],
      ...(customerId ? { customer: customerId } : { customer_email: email }),
      // Set by our server, so the webhook can trust it to say who is paying.
      subscription_data: { metadata: { userId } },
      success_url: `${config.WEB_ORIGIN}/billing?checkout=success`,
      cancel_url: `${config.WEB_ORIGIN}/billing?checkout=cancelled`,
    });
    return { url: session.url! };
  }

  async changePlan(subscriptionId: string, plan: PaidPlan) {
    const { items } = await this.stripe.subscriptions.retrieve(subscriptionId);
    try {
      await this.stripe.subscriptions.update(subscriptionId, {
        items: [{ id: items.data[0]!.id, price: await this.priceFor(plan) }],
        proration_behavior: 'always_invoice',
        // Leave the plan as it is if the card is refused.
        payment_behavior: 'error_if_incomplete',
        cancel_at_period_end: false,
      });
    } catch (err) {
      if (err instanceof Stripe.errors.StripeCardError) throw new PaymentDeclined(err.message);
      throw err;
    }
  }

  async cancel(subscriptionId: string, when: 'now' | 'period_end') {
    if (when === 'now') await this.stripe.subscriptions.cancel(subscriptionId);
    else await this.stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
  }

  async resume(subscriptionId: string) {
    await this.stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: false });
  }

  async getSubscription(subscriptionId: string): Promise<GatewaySubscription> {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const item = sub.items.data[0]!;
    const plan = (Object.keys(LOOKUP_KEYS) as PaidPlan[]).find((p) => LOOKUP_KEYS[p] === item.price.lookup_key);
    const userId = sub.metadata.userId;
    if (!plan || !userId) throw new Error(`Subscription ${sub.id} was not created by FlowPilot`);

    return {
      id: sub.id,
      userId,
      customerId: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
      plan,
      // A status we have never heard of changes nothing until we decide what it means.
      status: STATUS[sub.status] ?? 'incomplete',
      createdAt: new Date(sub.created * 1000),
      currentPeriodEnd: new Date(item.current_period_end * 1000),
      cancelAtPeriodEnd: sub.cancel_at_period_end,
    };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): GatewayEvent {
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, headers['stripe-signature'] ?? '', this.webhookSecret);
    } catch {
      throw new InvalidSignature();
    }
    return {
      id: event.id,
      type: event.type,
      subscriptionId: subscriptionIdOf(event),
      paymentFailed: event.type === 'invoice.payment_failed',
    };
  }

  private async priceFor(plan: PaidPlan): Promise<string> {
    const cached = this.prices.get(plan);
    if (cached) return cached;
    const { data } = await this.stripe.prices.list({ lookup_keys: [LOOKUP_KEYS[plan]], active: true });
    if (!data[0]) throw new Error('Stripe prices are missing. Run: npm run stripe:setup -w api');
    this.prices.set(plan, data[0].id);
    return data[0].id;
  }
}

function subscriptionIdOf(event: Stripe.Event): string | null {
  const idOf = (ref: string | { id: string } | null | undefined) => (typeof ref === 'string' ? ref : (ref?.id ?? null));

  switch (event.type) {
    case 'checkout.session.completed':
      return idOf(event.data.object.subscription);
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      return event.data.object.id;
    case 'invoice.paid':
    case 'invoice.payment_failed':
      return idOf(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
}
