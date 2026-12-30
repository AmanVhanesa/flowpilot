// The shapes returned by the API. Dates arrive as ISO strings.

export type PlanId = 'free' | 'pro' | 'business';

export interface Plan {
  id: PlanId;
  name: string;
  priceUsd: number;
  maxWebsites: number | null;
  minIntervalMinutes: number;
  aiSuggestions: boolean;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  plan: Plan;
}

export type RunStatus = 'queued' | 'running' | 'retrying' | 'analysing' | 'succeeded' | 'failed';

export interface Run {
  id: string;
  trigger: 'schedule' | 'manual';
  status: RunStatus;
  overallScore: number | null;
  error: string | null;
  aiStatus: 'not_in_plan' | 'pending' | 'done' | 'failed';
  retryAt: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Website {
  id: string;
  name: string;
  url: string;
  intervalMinutes: number;
  status: 'active' | 'paused';
  pausedBy: 'user' | 'plan' | null;
  nextRunAt: string;
}

export interface WebsiteWithRun extends Website {
  latestRun: Run | null;
}

export interface WebsiteDetail extends Website {
  /** When the next manual audit is allowed. null means now. */
  manualRunAt: string | null;
}

export type Category = 'seo' | 'performance' | 'accessibility' | 'content' | 'security';
export type Severity = 'high' | 'medium' | 'low';

export interface Report {
  finalUrl: string;
  overallScore: number;
  categories: Record<Category, number>;
  issues: { id: string; category: Category; severity: Severity; title: string; detail: string; pages: string[] }[];
  passed: { id: string; category: Category; title: string }[];
  pages: { url: string; status: number; responseMs: number; bytes: number; title: string | null }[];
  failedPages: { url: string; reason: string }[];
  pageSpeed: {
    status: 'ok' | 'not_configured' | 'failed';
    score?: number;
    lcpMs?: number;
    cls?: number;
    tbtMs?: number;
  };
}

export interface Suggestion {
  title: string;
  category: 'seo' | 'speed' | 'accessibility' | 'content';
  priority: Severity;
  why: string;
  how: string;
}

export interface RunDetail extends Run {
  report: Report | null;
  ai: { status: Run['aiStatus']; model: string | null; summary: string | null; suggestions: Suggestion[]; error: string | null };
}

export interface RunPage {
  runs: Run[];
  page: number;
  pages: number;
  total: number;
}

export interface Billing {
  provider: 'stripe' | 'mock';
  plan: Plan;
  plans: Plan[];
  status: 'active' | 'past_due';
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  activeWebsites: number;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  disabled: boolean;
  plan: string;
  websites: number;
  createdAt: string;
}

export interface AdminUserPage {
  users: AdminUser[];
  page: number;
  pages: number;
  total: number;
}

export const isInProgress = (run: Run | null | undefined) =>
  Boolean(run && run.status !== 'succeeded' && run.status !== 'failed');
