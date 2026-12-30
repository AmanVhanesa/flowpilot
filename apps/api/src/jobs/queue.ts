import type { Types } from 'mongoose';
import { randomToken } from '../lib/crypto.js';
import { isDuplicateKey } from '../lib/errors.js';
import type { Plan } from '../lib/plans.js';
import { AuditRun, type AuditRunDoc } from '../models/AuditRun.js';

/** Longer than any stage can take. A run still locked after this belonged to a dead worker. */
export const LEASE_MS = 5 * 60_000;

/** When a job becomes due, and where it stands in line. */
export function queuePosition(plan: Plan, availableAt: Date) {
  return { availableAt, rank: new Date(availableAt.getTime() - plan.queueHeadStartMs) };
}

interface NewRun {
  website: Types.ObjectId;
  user: Types.ObjectId;
  /** Identifies the occurrence, e.g. the scheduled time. Same slot, same run. */
  slot: string;
  trigger: 'schedule' | 'manual';
  plan: Plan;
}

/** Returns null if this slot already has a run or the website still has an unfinished one. */
export async function enqueue({ website, user, slot, trigger, plan }: NewRun): Promise<AuditRunDoc | null> {
  try {
    return await AuditRun.create({
      website,
      user,
      trigger,
      runKey: `${website}:${slot}`,
      ...queuePosition(plan, new Date()),
    });
  } catch (err) {
    if (isDuplicateKey(err)) return null;
    throw err;
  }
}

/** Atomically takes the next due run, including runs whose worker died mid-way. */
export function claimNext(now = new Date()): Promise<AuditRunDoc | null> {
  return AuditRun.findOneAndUpdate(
    {
      active: true,
      availableAt: { $lte: now },
      $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }],
    },
    {
      $set: { lockToken: randomToken(), lockedUntil: new Date(now.getTime() + LEASE_MS) },
      $inc: { attempts: 1 },
      $min: { startedAt: now },
    },
    { sort: { rank: 1 }, returnDocument: 'after' },
  ).exec();
}

/**
 * Writes the outcome of a stage and lets go of the lock, but only if we still
 * hold it. A worker that stalled past its lease can't overwrite its successor.
 */
export async function release(run: AuditRunDoc, changes: Record<string, unknown>): Promise<boolean> {
  const res = await AuditRun.updateOne(
    { _id: run._id, lockToken: run.lockToken },
    { $set: { ...changes, lockToken: null, lockedUntil: null } },
  );
  return res.matchedCount === 1;
}
