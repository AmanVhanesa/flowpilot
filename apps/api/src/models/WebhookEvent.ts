import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    provider: { type: String, required: true },
    eventId: { type: String, required: true },
    type: { type: String, required: true },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
schema.index({ provider: 1, eventId: 1 }, { unique: true });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

export const WebhookEvent = model('WebhookEvent', schema);
