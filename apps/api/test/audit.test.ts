import { describe, expect, it } from 'vitest';
import { parseReply } from '../src/ai/analyse.js';
import { suggestFromRules } from '../src/ai/rules.js';
import { CHECKS, slide } from '../src/audit/checks.js';
import { isPublicAddress } from '../src/audit/http.js';
import { type PageSource, parsePage } from '../src/audit/parsePage.js';
import { parseSafely } from '../src/audit/parseSafely.js';
import { buildReport, CATEGORY_WEIGHTS } from '../src/audit/score.js';
import type { CrawlResult } from '../src/audit/types.js';
import { loadConfig } from '../src/config.js';
import { TransientError } from '../src/lib/retry.js';
import { GOOD_PAGE } from './helpers.js';

const response = (body: string, overrides: Partial<PageSource> = {}): PageSource => ({
  url: 'https://example.com/',
  status: 200,
  contentEncoding: 'br',
  robotsHeader: '',
  body,
  bytes: body.length,
  responseMs: 100,
  ...overrides,
});

const crawlOf = (...pages: PageSource[]): CrawlResult => ({
  requestedUrl: pages[0]!.url,
  finalUrl: pages[0]!.url,
  pages: pages.map((p) => parsePage(p).facts),
  failedPages: [],
  robotsTxt: { found: true },
  sitemap: { found: true, url: null },
  links: { checked: 5, broken: [] },
});

const noPageSpeed = { status: 'not_configured' } as const;
const BAD_PAGE = '<html><body><img src="http://x/a.png"><h2>a</h2><h4>b</h4><input></body></html>';

describe('network guard', () => {
  it.each(['127.0.0.1', '10.0.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', '::ffff:127.0.0.1'])(
    'refuses %s',
    (ip) => expect(isPublicAddress(ip)).toBe(false),
  );
  it.each(['8.8.8.8', '2606:4700::1111'])('allows %s', (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe('page parser', () => {
  it('tells a decorative image from a missing alt', () => {
    const { facts } = parsePage(response('<img alt=""><img alt="Logo"><img><img aria-hidden="true">'));
    expect(facts.images).toEqual({ total: 3, missingAlt: 1 });
  });

  it('reads schema types from @graph and survives broken JSON-LD', () => {
    const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;
    const { facts } = parsePage(response(ld('{"@graph":[{"@type":"WebSite"},{"@type":["Store"]}]}') + ld('{oops')));
    expect(facts.schemaTypes).toEqual(['WebSite', 'Store']);
  });

  it('does not count scripts as words', () => {
    expect(parsePage(response('<p>two words</p><script>one two three</script>')).facts.wordCount).toBe(2);
  });
});

describe('parser isolation', () => {
  const result = (body: string) => ({ ...response(body), headers: new Headers() });

  it('gives the same answer from the worker thread', async () => {
    const { facts, links } = await parseSafely(result(GOOD_PAGE));
    expect(facts.title).toBe('A perfectly reasonable page title');
    expect(links).toContain('https://example.com/about');
  });

  it('survives a page built to break parsers', async () => {
    const outcome = await parseSafely(result('<div>'.repeat(500_000))).catch((err) => err);
    // Either it copes or it reports an audit error. What it must not do is hang or crash us.
    expect(outcome.facts ?? outcome.code).toBeTruthy();
  });
});

describe('scoring', () => {
  it('has weights that add up to 100', () => {
    expect(Object.values(CATEGORY_WEIGHTS).reduce((a, b) => a + b)).toBe(100);
  });

  it('gives a clean site 100 and no issues', () => {
    const report = buildReport(crawlOf(response(GOOD_PAGE)), noPageSpeed);
    expect(report.issues).toEqual([]);
    expect(report.overallScore).toBe(100);
  });

  it('scores a poor site low, worst issues first', () => {
    const page = response(BAD_PAGE, { url: 'http://example.com/', contentEncoding: '', responseMs: 3000 });
    const site = { ...crawlOf(page), robotsTxt: { found: false }, sitemap: { found: false, url: null } };
    const report = buildReport(site, noPageSpeed);
    expect(report.overallScore).toBeLessThan(40);
    expect(report.issues[0]!.severity).toBe('high');
    expect(report.issues.map((i) => i.id)).toEqual(expect.arrayContaining(['https', 'title', 'image-alt', 'h1']));
  });

  it('scores partial failures in proportion', () => {
    const site = crawlOf(response(GOOD_PAGE), response(BAD_PAGE, { url: 'https://example.com/b' }));
    const title = CHECKS.find((c) => c.id === 'title')!.run(site);
    expect(title).toMatchObject({ score: 0.5, pages: ['https://example.com/b'] });
  });

  it('slides between good and poor', () => {
    expect([500, 600, 1550, 2500, 9000].map((ms) => slide(ms, 600, 2500))).toEqual([1, 1, 0.5, 0, 0]);
  });
});

describe('AI replies', () => {
  const report = buildReport(crawlOf(response(BAD_PAGE)), noPageSpeed);
  const suggestion = { title: 'Add titles', category: 'seo', priority: 'high', why: 'None set', how: 'Add them' };

  it('accepts JSON wrapped in a code fence and drops issue ids that do not exist', () => {
    const reply = { summary: 'Needs work', suggestions: [{ ...suggestion, issueIds: ['title', 'made-up'] }] };
    const parsed = parseReply(`\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``, report);
    expect(parsed.suggestions[0]!.issueIds).toEqual(['title']);
  });

  it('takes the priority from the report, not from the model', () => {
    const overstated = { ...suggestion, priority: 'high', issueIds: ['heading-order'] };
    const reply = JSON.stringify({ summary: 'Needs work', suggestions: [overstated] });
    expect(parseReply(reply, report).suggestions[0]!.priority).toBe('low');
  });

  it('keeps the good suggestions when one is malformed, and understands our own category names', () => {
    const suggestions = [{ ...suggestion, category: 'Performance' }, { title: 'No details' }];
    const parsed = parseReply(JSON.stringify({ summary: 'Needs work', suggestions }), report);
    expect(parsed.suggestions.map((s) => s.category)).toEqual(['speed']);
  });

  it('accepts an empty list only when there is nothing to fix', () => {
    const reply = JSON.stringify({ summary: 'All good', suggestions: [] });
    expect(() => parseReply(reply, report)).toThrow(TransientError);
    expect(parseReply(reply, { ...report, issues: [] }).suggestions).toEqual([]);
  });

  it.each(['Sure! Here are some tips.', '{"summary":"ok"}', ''])('asks for a retry on %j', (reply) => {
    expect(() => parseReply(reply, report)).toThrow(TransientError);
  });

  it('has a rule-based answer for every check', () => {
    const issues = CHECKS.map((c) => ({ id: c.id, category: c.category, severity: c.severity, title: c.bad, detail: 'detail', pages: [] }));
    for (const issue of issues) {
      const { suggestions } = suggestFromRules({ ...report, issues: [issue] });
      expect(suggestions[0]!.how).not.toMatch(/Review the pages/);
    }
  });
});

describe('configuration', () => {
  it('refuses to start in production with development secrets', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
  });
  it('refuses live Stripe keys', () => {
    expect(() => loadConfig({ STRIPE_SECRET_KEY: 'sk_live_x' })).toThrow(/test-mode/);
  });
});
