import { CHECKS } from './checks.js';
import type { AuditReport, Category, CrawlResult, Issue, PageSpeed, Severity } from './types.js';

export const CATEGORY_WEIGHTS: Record<Category, number> = {
  seo: 30,
  performance: 25,
  accessibility: 20,
  content: 15,
  security: 10,
};

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function buildReport(site: CrawlResult, pageSpeed: PageSpeed, now = new Date()): AuditReport {
  const issues: Issue[] = [];
  const passed: AuditReport['passed'] = [];
  const totals = Object.fromEntries(
    Object.keys(CATEGORY_WEIGHTS).map((c) => [c, { earned: 0, possible: 0 }]),
  ) as Record<Category, { earned: number; possible: number }>;

  for (const check of CHECKS) {
    const { score, detail = '', pages = [] } = check.run(site);
    totals[check.category].earned += score * check.weight;
    totals[check.category].possible += check.weight;

    if (score >= 1) passed.push({ id: check.id, category: check.category, title: check.good });
    else {
      issues.push({
        id: check.id,
        category: check.category,
        severity: check.severity,
        title: check.bad,
        detail,
        pages: pages.slice(0, 10),
      });
    }
  }

  const categories = Object.fromEntries(
    Object.entries(totals).map(([name, t]) => [name, Math.round((t.earned / t.possible) * 100)]),
  ) as Record<Category, number>;

  // Lighthouse runs a real browser, so when we have it, it counts for half.
  if (pageSpeed.status === 'ok' && pageSpeed.score !== undefined) {
    categories.performance = Math.round((categories.performance + pageSpeed.score) / 2);
  }

  const overallScore = Math.round(
    Object.entries(CATEGORY_WEIGHTS).reduce((acc, [name, weight]) => acc + categories[name as Category] * weight, 0) / 100,
  );

  issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  return { ...site, generatedAt: now.toISOString(), overallScore, categories, issues, passed, pageSpeed };
}
