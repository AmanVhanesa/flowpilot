import type { IncomingHttpHeaders } from 'node:http';
import type { PlanId } from '../lib/plans.js';

export type PaidPlan = Exclude<PlanId, 'free'>;

/** A subscription as the gateway sees it right now, in our vocabulary. */
export interface GatewaySubscription {
  id: string;
  userId: string;
  customerId: string | null;
  plan: PaidPlan;
  status: 'incomplete' | 'active' | 'past_due' | 'canceled';
  createdAt: Date;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

export interface GatewayEvent {
  id: string;
  type: string;
  /** null for events that have nothing to do with a subscription */
  subscriptionId: string | null;
  paymentFailed: boolean;
}

/** Everything the app needs from a payment provider. Stripe and the mock both implement it. */
export interface PaymentGateway {
  readonly name: 'stripe' | 'mock';
  createCheckout(input: {
    userId: string;
    email: string;
    customerId: string | null;
    plan: PaidPlan;
  }): Promise<{ url: string }>;
  changePlan(subscriptionId: string, plan: PaidPlan): Promise<void>;
  cancel(subscriptionId: string, when: 'now' | 'period_end'): Promise<void>;
  /** Undoes a cancellation that is waiting for the period to end. */
  resume(subscriptionId: string): Promise<void>;
  getSubscription(subscriptionId: string): Promise<GatewaySubscription>;
  /** Throws InvalidSignature unless the gateway really sent this request. */
  verifyWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): GatewayEvent;
}

export class InvalidSignature extends Error {}
/** The card was refused. The message is safe to show to the user. */
export class PaymentDeclined extends Error {}
