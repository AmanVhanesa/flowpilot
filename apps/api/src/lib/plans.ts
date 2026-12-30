export type PlanId = 'free' | 'pro' | 'business';

export interface Plan {
  id: PlanId;
  name: string;
  priceUsd: number;
  /** null means unlimited */
  maxWebsites: number | null;
  minIntervalMinutes: number;
  aiSuggestions: boolean;
  /** How far ahead of its real due time a job is ranked in the queue. */
  queueHeadStartMs: number;
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free',
    name: 'Free',
    priceUsd: 0,
    maxWebsites: 1,
    minIntervalMinutes: 24 * 60,
    aiSuggestions: false,
    queueHeadStartMs: 0,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceUsd: 19,
    maxWebsites: 10,
    minIntervalMinutes: 60,
    aiSuggestions: true,
    queueHeadStartMs: 0,
  },
  business: {
    id: 'business',
    name: 'Business',
    priceUsd: 79,
    maxWebsites: null,
    minIntervalMinutes: 15,
    aiSuggestions: true,
    queueHeadStartMs: 10 * 60_000,
  },
};

/** Every schedule the product offers, in minutes. Plans unlock a suffix of this list. */
export const INTERVALS = [15, 60, 6 * 60, 24 * 60, 7 * 24 * 60] as const;
