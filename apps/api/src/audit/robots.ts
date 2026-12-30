import { createRequire } from 'node:module';
import { AuditError } from './errors.js';
import { request, ROBOTS_AGENT } from './http.js';

interface Parsed {
  isAllowed(url: string, ua?: string): boolean | undefined;
  getCrawlDelay(ua?: string): number | undefined;
  getSitemaps(): string[];
}
// robots-parser is CommonJS and ships no usable types.
const parse = createRequire(import.meta.url)('robots-parser') as (url: string, body: string) => Parsed;

export interface Robots {
  found: boolean;
  sitemaps: string[];
  delayMs: number;
  allows(url: string): boolean;
}

export async function loadRobots(origin: string): Promise<Robots> {
  const url = new URL('/robots.txt', origin).href;
  const res = await request(url, { maxBytes: 500_000 });

  // RFC 9309: a missing file allows everything, a broken server allows nothing.
  if (res.status === 429 || res.status >= 500) {
    throw new AuditError('http_error', `robots.txt answered with status ${res.status}, so the site was not crawled`, true);
  }
  // Some sites answer unknown paths with a 200 HTML page. That isn't a robots file.
  const isFile = res.status === 200 && !/^\s*</.test(res.body);
  if (!isFile) return { found: false, sitemaps: [], delayMs: 0, allows: () => true };

  const rules = parse(url, res.body);
  return {
    found: true,
    sitemaps: rules.getSitemaps(),
    delayMs: Math.min((rules.getCrawlDelay(ROBOTS_AGENT) ?? 0) * 1000, 5_000),
    allows: (target) => rules.isAllowed(target, ROBOTS_AGENT) !== false,
  };
}
