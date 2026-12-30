import { gateway, gatewayFor, mockGateway } from '../billing/index.js';
import { type PaidPlan, PaymentDeclined } from '../billing/gateway.js';
import { HttpError } from '../lib/errors.js';
import { type PlanId, PLANS } from '../lib/plans.js';
import { Subscription } from '../models/Subscription.js';
import type { UserDoc } from '../models/User.js';
import { Website } from '../models/Website.js';
import { planOf } from './plans.js';

export async function getBilling(user: UserDoc) {
  const subscription = await Subscription.findOne({ user: user._id });
  const live = subscription && subscription.status !== 'canceled' ? subscription : null;
  return {
    provider: gateway.name,
    plan: planOf(subscription),
    plans: Object.values(PLANS),
    status: live?.status ?? 'active',
    currentPeriodEnd: live?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: live?.cancelAtPeriodEnd ?? false,
    activeWebsites: await Website.countDocuments({ user: user._id, status: 'active' }),
  };
}

/** Starts a checkout or switches an existing subscription. A returned url means "send the user there". */
export async function choosePlan(user: UserDoc, plan: PaidPlan): Promise<{ url: string | null }> {
  const current = await Subscription.findOne({ user: user._id });
  if (!current || current.status === 'canceled') {
    const customerId = current?.provider === gateway.name ? current.customerId : null;
    return gateway.createCheckout({ userId: user.id, email: user.email, customerId: customerId ?? null, plan });
  }
  if (current.plan === plan) throw new HttpError(409, 'same_plan', `You are already on ${PLANS[plan as PlanId].name}`);
  await declinedAs402(gatewayFor(current.provider).changePlan(current.subscriptionId!, plan));
  return { url: null };
}

export async function cancelSubscription(user: UserDoc, when: 'now' | 'period_end') {
  const sub = await requireSubscription(user);
  await gatewayFor(sub.provider).cancel(sub.subscriptionId!, when);
}

export async function resumeSubscription(user: UserDoc) {
  const sub = await requireSubscription(user);
  await gatewayFor(sub.provider).resume(sub.subscriptionId!);
}

export async function payMockCheckout(user: UserDoc, checkoutId: string, cardNumber: string) {
  await declinedAs402(mockGateway.pay(checkoutId, user.id as string, cardNumber));
}

export async function simulateMockEvent(user: UserDoc, event: Parameters<typeof mockGateway.simulate>[1]) {
  const sub = await requireSubscription(user);
  await mockGateway.simulate(sub.subscriptionId!, event);
}

async function requireSubscription(user: UserDoc) {
  const sub = await Subscription.findOne({ user: user._id, status: { $ne: 'canceled' } });
  if (!sub) throw new HttpError(409, 'no_subscription', 'You do not have a paid subscription');
  return sub;
}

async function declinedAs402<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    if (err instanceof PaymentDeclined) throw new HttpError(402, 'payment_declined', err.message);
    throw err;
  }
}
