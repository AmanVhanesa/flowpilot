import Stripe from 'stripe';
import { config } from '../config.js';
import type { PaymentGateway } from './gateway.js';
import { MockGateway } from './mockGateway.js';
import { StripeGateway } from './stripeGateway.js';
import { handleWebhook } from './webhooks.js';

export const mockGateway: MockGateway = new MockGateway(config.MOCK_WEBHOOK_SECRET, (body, headers) =>
  handleWebhook(mockGateway, body, headers),
);

const stripeGateway =
  config.STRIPE_SECRET_KEY && config.STRIPE_WEBHOOK_SECRET
    ? new StripeGateway(new Stripe(config.STRIPE_SECRET_KEY), config.STRIPE_WEBHOOK_SECRET)
    : null;

/** The gateway for new checkouts. */
export const gateway: PaymentGateway =
  config.BILLING_PROVIDER === 'stripe' && stripeGateway ? stripeGateway : mockGateway;

/** Existing subscriptions stay with the gateway that created them. */
export function gatewayFor(name: string): PaymentGateway {
  if (name === 'mock' && config.BILLING_PROVIDER === 'mock') return mockGateway;
  if (name === 'stripe' && stripeGateway) return stripeGateway;
  throw new Error(`Payment gateway "${name}" is not configured`);
}
