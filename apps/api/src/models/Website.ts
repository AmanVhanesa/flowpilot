import { type HydratedDocument, type InferSchemaType, Schema, model } from 'mongoose';

const schema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    url: { type: String, required: true },
    intervalMinutes: { type: Number, required: true },
    status: { type: String, enum: ['active', 'paused'], default: 'active', required: true },
    /** 'plan' means a downgrade paused it, so an upgrade may resume it. */
    pausedBy: { type: String, enum: ['user', 'plan', null], default: null },
    nextRunAt: { type: Date, required: true },
  },
  { timestamps: true },
);
schema.index({ user: 1, url: 1 }, { unique: true });
schema.index({ status: 1, nextRunAt: 1 });

export type WebsiteDoc = HydratedDocument<InferSchemaType<typeof schema>>;
export const Website = model('Website', schema);
