import { analyseReport } from '../ai/analyse.js';
import { crawl } from '../audit/crawl.js';
import { AuditError } from '../audit/errors.js';
import { getPageSpeed } from '../audit/pageSpeed.js';
import { buildReport } from '../audit/score.js';
import type { AuditReport } from '../audit/types.js';
import { logger } from '../lib/logger.js';
import type { Plan } from '../lib/plans.js';
import { backoffMs, TransientError } from '../lib/retry.js';
import { AuditRun, type AuditRunDoc } from '../models/AuditRun.js';
import { Website } from '../models/Website.js';
import { alertAuditFailed } from '../services/alerts.js';
import { getUserPlan } from '../services/plans.js';
import { queuePosition, release } from './queue.js';

const MAX_CRAWL_ATTEMPTS = 3;
const MAX_AI_ATTEMPTS = 4;

/**
 * Does one stage of a claimed run. Each stage saves its result before the next
 * begins, so a crash during the AI step never causes a second crawl.
 */
export async function processRun(run: AuditRunDoc): Promise<void> {
  const plan = await getUserPlan(run.user);
  if (run.status === 'analysing') await analyseStage(run, plan);
  else await crawlStage(run, plan);
}

async function crawlStage(run: AuditRunDoc, plan: Plan) {
  const website = await Website.findById(run.website);
  if (!website) {
    await AuditRun.deleteOne({ _id: run._id });
    return;
  }

  try {
    // Only possible if earlier attempts died without reporting back.
    if (run.attempts > MAX_CRAWL_ATTEMPTS) throw new Error('The audit was interrupted too many times');

    const site = await crawl(website.url);
    const report = buildReport(site, await getPageSpeed(site.finalUrl));
    await release(run, {
      report,
      overallScore: report.overallScore,
      error: null,
      attempts: 0,
      ...(plan.aiSuggestions
        ? { status: 'analysing', ...queuePosition(plan, new Date()) }
        : { status: 'succeeded', active: false, finishedAt: new Date(), 'ai.status': 'not_in_plan' }),
    });
  } catch (err) {
    const known = err instanceof AuditError;
    const error = {
      code: known ? err.code : 'internal',
      message: known ? err.message : 'Something went wrong on our side while auditing this site',
    };
    if (!known) logger.error({ err, run: run.id }, 'audit crashed');

    const canRetry = run.attempts < MAX_CRAWL_ATTEMPTS && (!known || err.retryable);
    if (canRetry) {
      await release(run, { error, ...queuePosition(plan, new Date(Date.now() + backoffMs(run.attempts))) });
      return;
    }
    const saved = await release(run, { error, status: 'failed', active: false, finishedAt: new Date() });
    if (saved) await alertAuditFailed(run, website, error.message);
  }
}

async function analyseStage(run: AuditRunDoc, plan: Plan) {
  const done = { status: 'succeeded', active: false, finishedAt: new Date() };
  if (!plan.aiSuggestions) {
    // Downgraded between the crawl and now.
    await release(run, { ...done, 'ai.status': 'not_in_plan' });
    return;
  }

  try {
    if (run.attempts > MAX_AI_ATTEMPTS) throw new Error('The analysis was interrupted too many times');
    const { summary, suggestions, model } = await analyseReport(run.report as AuditReport);
    await release(run, {
      ...done,
      finishedAt: new Date(),
      ai: { status: 'done', model, summary, suggestions, error: null },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.warn({ run: run.id, attempt: run.attempts, message }, 'AI step failed');

    if (err instanceof TransientError && run.attempts < MAX_AI_ATTEMPTS) {
      const wait = Math.max(backoffMs(run.attempts), Math.min(err.retryAfterMs ?? 0, 60 * 60_000));
      await release(run, { 'ai.error': message, ...queuePosition(plan, new Date(Date.now() + wait)) });
      return;
    }
    // The audit itself is good, so the run succeeds and only the AI part is marked failed.
    await release(run, { ...done, 'ai.status': 'failed', 'ai.error': message });
  }
}
