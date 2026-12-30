import Stripe from 'stripe';
import type { PaidPlan } from '../billing/gateway.js';
import { LOOKUP_KEYS } from '../billing/stripeGateway.js';
import { PLANS } from '../lib/plans.js';

/** Creates the two products and prices in the Stripe test account. Safe to run again. */
const secretKey = process.env.STRIPE_SECRET_KEY;
if (!secretKey?.startsWith('sk_test_')) throw new Error('Set STRIPE_SECRET_KEY to a test-mode key first');
const stripe = new Stripe(secretKey);

for (const plan of Object.keys(LOOKUP_KEYS) as PaidPlan[]) {
  const lookupKey = LOOKUP_KEYS[plan];
  const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true });
  if (existing.data[0]) {
    console.log(`${lookupKey}: already exists`);
    continue;
  }
  const price = await stripe.prices.create({
    currency: 'usd',
    unit_amount: PLANS[plan].priceUsd * 100,
    recurring: { interval: 'month' },
    lookup_key: lookupKey,
    product_data: { name: `FlowPilot ${PLANS[plan].name}` },
  });
  console.log(`${lookupKey}: created ${price.id}`);
}
