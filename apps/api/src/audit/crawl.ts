import { setTimeout as sleep } from 'node:timers/promises';
import { AuditError } from './errors.js';
import { type HttpResult, request } from './http.js';
import { parseSafely } from './parseSafely.js';
import { loadRobots, type Robots } from './robots.js';
import type { CrawlResult, PageFacts } from './types.js';

const MAX_INTERNAL_PAGES = 5;
const LINK_SAMPLE = 10;
const POLITE_DELAY_MS = 250;
/** After this long we stop starting new requests and report on what we have. */
const TIME_BUDGET_MS = 75_000;

const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|gz|mp[34]|webm|docx?|xlsx?|pptx?|css|js|json|xml|rss)$/i;

export async function crawl(startUrl: string): Promise<CrawlResult> {
  const deadline = Date.now() + TIME_BUDGET_MS;

  let robots = await loadRobots(startUrl);
  assertAllowed(robots, startUrl);
  const home = await request(startUrl, { timeoutMs: 15_000 });
  if (new URL(home.url).origin !== new URL(startUrl).origin) {
    // http → https or apex → www: the rules that count are those of the final host.
    robots = await loadRobots(home.url);
    assertAllowed(robots, home.url);
  }
  assertUsable(home);

  const first = await parseSafely(home);
  const pages: PageFacts[] = [first.facts];
  const failedPages: CrawlResult['failedPages'] = [];
  const delay = Math.max(POLITE_DELAY_MS, robots.delayMs);

  const candidates = first.links.filter(
    (link) => sameSite(link, home.url) && !samePage(link, home.url) && robots.allows(link),
  );
  const toCrawl = pickPages(candidates);
  const seen = new Set([pageKey(home.url)]);

  for (const link of toCrawl) {
    if (Date.now() > deadline) break;
    await sleep(delay);
    try {
      const res = await request(link);
      if (!sameSite(res.url, home.url) || seen.has(pageKey(res.url))) continue;
      seen.add(pageKey(res.url));
      if (res.status >= 400) failedPages.push({ url: link, reason: `HTTP ${res.status}` });
      else if (isHtml(res)) pages.push((await parseSafely(res)).facts);
    } catch (err) {
      // One bad inner page is a finding, not a reason to throw the audit away.
      failedPages.push({ url: link, reason: err instanceof AuditError ? err.message : 'Request failed' });
    }
  }

  const sample = candidates.filter((link) => !toCrawl.includes(link)).slice(0, LINK_SAMPLE);
  const links = await checkLinks(sample, delay, deadline);
  for (const page of failedPages) {
    const status = Number(/^HTTP (\d+)$/.exec(page.reason)?.[1]);
    if (isBroken(status)) links.broken.push({ url: page.url, status });
  }
  links.checked += pages.length - 1 + failedPages.length;

  return {
    requestedUrl: startUrl,
    finalUrl: home.url,
    pages,
    failedPages,
    robotsTxt: { found: robots.found },
    sitemap: await findSitemap(robots, home.url),
    links,
  };
}

function assertAllowed(robots: Robots, url: string) {
  if (!robots.allows(url)) {
    throw new AuditError('robots_disallowed', 'robots.txt does not allow FlowPilotBot to crawl this page');
  }
}

function assertUsable(res: HttpResult) {
  const { host } = new URL(res.url);
  if ([401, 403, 451].includes(res.status) || res.headers.get('cf-mitigated')) {
    throw new AuditError('blocked', `${host} blocked the crawler (HTTP ${res.status})`);
  }
  if (res.status === 429 || res.status >= 500) {
    throw new AuditError('http_error', `${host} answered with HTTP ${res.status}`, true);
  }
  if (res.status >= 400) throw new AuditError('http_error', `${host} answered with HTTP ${res.status}`);
  if (!isHtml(res)) throw new AuditError('not_html', 'The address does not return an HTML page');
}

const isHtml = (res: HttpResult) => /html/i.test(res.headers.get('content-type') ?? 'text/html');
const isBroken = (status: number) => status === 404 || status === 410 || status >= 500;

const bareHost = (url: string) => new URL(url).host.replace(/^www\./, '');
const sameSite = (a: string, b: string) => bareHost(a) === bareHost(b);
const pageKey = (url: string) => bareHost(url) + new URL(url).pathname.replace(/\/$/, '');
const samePage = (a: string, b: string) => pageKey(a) === pageKey(b);

/** The first few distinct pages in document order, which in practice is the main navigation. */
function pickPages(links: string[]): string[] {
  const picked = new Map<string, string>();
  for (const link of links) {
    if (picked.size === MAX_INTERNAL_PAGES) break;
    if (NOT_A_PAGE.test(new URL(link).pathname)) continue;
    if (!picked.has(pageKey(link))) picked.set(pageKey(link), link);
  }
  return [...picked.values()];
}

async function checkLinks(sample: string[], delay: number, deadline: number): Promise<CrawlResult['links']> {
  const result: CrawlResult['links'] = { checked: 0, broken: [] };
  for (const url of sample) {
    if (Date.now() > deadline) break;
    await sleep(delay);
    try {
      let res = await request(url, { method: 'HEAD', timeoutMs: 6_000 });
      // Plenty of servers answer HEAD wrongly. Confirm with GET before calling a link broken.
      if (res.status >= 400) res = await request(url, { timeoutMs: 6_000, maxBytes: 1_000 });
      result.checked++;
      if (isBroken(res.status)) result.broken.push({ url, status: res.status });
    } catch {
      // Timed out or reset: inconclusive, so it is left out of the count.
    }
  }
  return result;
}

async function findSitemap(robots: Robots, homeUrl: string): Promise<CrawlResult['sitemap']> {
  const candidates = [...robots.sitemaps.slice(0, 2), new URL('/sitemap.xml', homeUrl).href];
  for (const url of new Set(candidates)) {
    try {
      const res = await request(url, { maxBytes: 100_000 });
      if (res.status === 200 && (url.endsWith('.gz') || /<(urlset|sitemapindex)/i.test(res.body))) {
        return { found: true, url };
      }
    } catch {
      // Try the next candidate.
    }
  }
  return { found: false, url: null };
}
