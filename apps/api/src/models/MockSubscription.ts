import { Schema, model } from 'mongoose';

/**
 * The mock gateway's own database: what Stripe would store on its side.
 * Nothing outside billing/mockProvider.ts reads it.
 */
const schema = new Schema(
  {
    user: { type: String, required: true },
    plan: { type: String, enum: ['pro', 'business'], required: true },
    status: { type: String, enum: ['incomplete', 'active', 'past_due', 'canceled'], default: 'incomplete', required: true },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false, required: true },
  },
  { timestamps: true },
);

export const MockSubscription = model('MockSubscription', schema);
