import { z } from 'zod';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import type { PageSpeed } from './types.js';

const metric = z.object({ numericValue: z.number() }).optional();
const responseSchema = z.object({
  lighthouseResult: z.object({
    categories: z.object({ performance: z.object({ score: z.number() }) }),
    audits: z.object({
      'largest-contentful-paint': metric,
      'cumulative-layout-shift': metric,
      'total-blocking-time': metric,
    }),
  }),
});

/** Optional extra. Whatever goes wrong here, the audit itself still counts. */
export async function getPageSpeed(url: string): Promise<PageSpeed> {
  if (!config.PAGESPEED_API_KEY) return { status: 'not_configured' };

  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.search = new URLSearchParams({ url, strategy: 'mobile', category: 'performance' }).toString();
  try {
    const res = await fetch(endpoint, {
      headers: { 'x-goog-api-key': config.PAGESPEED_API_KEY },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { categories, audits } = responseSchema.parse(await res.json()).lighthouseResult;
    return {
      status: 'ok',
      score: Math.round(categories.performance.score * 100),
      lcpMs: audits['largest-contentful-paint']?.numericValue,
      cls: audits['cumulative-layout-shift']?.numericValue,
      tbtMs: audits['total-blocking-time']?.numericValue,
    };
  } catch (err) {
    logger.warn({ err, url }, 'PageSpeed Insights failed');
    return { status: 'failed' };
  }
}
