import { type HydratedDocument, type InferSchemaType, Schema, model } from 'mongoose';

/** Our copy of the gateway's subscription. Only billing/sync.ts writes to it. */
const schema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    provider: { type: String, enum: ['stripe', 'mock'], required: true },
    customerId: { type: String, default: null },
    subscriptionId: { type: String, default: null, index: true },
    plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free', required: true },
    status: { type: String, enum: ['active', 'past_due', 'canceled'], default: 'active', required: true },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false, required: true },
    /** When the state above was read from the gateway. Older reads never overwrite newer ones. */
    syncedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type SubscriptionDoc = HydratedDocument<InferSchemaType<typeof schema>>;
export const Subscription = model('Subscription', schema);
