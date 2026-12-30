import { type HydratedDocument, type InferSchemaType, Schema, model } from 'mongoose';

/**
 * One audit of one website. The document is the queue entry, the lock and the
 * result all at once, so there is no second store to fall out of step with.
 *
 *   queued ──crawl──▶ analysing ──AI──▶ succeeded
 *     │                  (skipped when the plan has no AI)
 *     └──▶ failed
 */
const schema = new Schema(
  {
    website: { type: Schema.Types.ObjectId, ref: 'Website', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** `<websiteId>:<slot>`. Unique, so a slot can never produce two runs. */
    runKey: { type: String, required: true, unique: true },
    trigger: { type: String, enum: ['schedule', 'manual'], required: true },
    status: { type: String, enum: ['queued', 'analysing', 'succeeded', 'failed'], default: 'queued', required: true },

    // Queue state
    /** true while there is still work to do */
    active: { type: Boolean, default: true, required: true },
    availableAt: { type: Date, required: true },
    /** availableAt minus the plan's head start; workers take the lowest first */
    rank: { type: Date, required: true },
    attempts: { type: Number, default: 0, required: true },
    lockToken: { type: String, default: null },
    lockedUntil: { type: Date, default: null },

    // Result
    /** Left unset until the first attempt, so the worker can stamp it with $min. */
    startedAt: { type: Date },
    finishedAt: { type: Date, default: null },
    error: { type: new Schema({ code: String, message: String }, { _id: false }), default: null },
    overallScore: { type: Number, default: null },
    /** AuditReport, see audit/types.ts */
    report: { type: Schema.Types.Mixed, default: null },
    ai: {
      status: { type: String, enum: ['not_in_plan', 'pending', 'done', 'failed'], default: 'pending', required: true },
      model: { type: String, default: null },
      summary: { type: String, default: null },
      /** Suggestion[], see ai/types.ts */
      suggestions: { type: Schema.Types.Mixed, default: [] },
      error: { type: String, default: null },
    },
  },
  { timestamps: true, minimize: false },
);

schema.index({ website: 1, createdAt: -1 });
schema.index({ active: 1, rank: 1 });
// At most one unfinished run per website, enforced by the database.
schema.index({ website: 1 }, { unique: true, partialFilterExpression: { active: true }, name: 'one_active_run' });

export type AuditRunDoc = HydratedDocument<InferSchemaType<typeof schema>>;
export const AuditRun = model('AuditRun', schema);
