import type { Category, CrawlResult, PageFacts, Severity } from './types.js';

/** `score` is 0..1. `detail` and `pages` are only shown when it is below 1. */
export interface CheckResult {
  score: number;
  detail?: string;
  pages?: string[];
}

export interface Check {
  id: string;
  category: Category;
  severity: Severity;
  /** Relative weight inside its category. */
  weight: number;
  /** Shown when the check passes. */
  good: string;
  /** Shown when it doesn't. */
  bad: string;
  run(site: CrawlResult): CheckResult;
}

/** Share of crawled pages that satisfy a rule. */
function perPage(ok: (page: PageFacts) => boolean, detail: (failing: PageFacts[]) => string) {
  return ({ pages }: CrawlResult): CheckResult => {
    const failing = pages.filter((p) => !ok(p));
    if (failing.length === 0) return { score: 1 };
    return { score: 1 - failing.length / pages.length, detail: detail(failing), pages: failing.map((p) => p.url) };
  };
}

function siteWide(ok: (site: CrawlResult) => boolean, detail: string) {
  return (site: CrawlResult): CheckResult => (ok(site) ? { score: 1 } : { score: 0, detail });
}

/** 1 at or below `good`, 0 at or above `poor`, a straight line in between. */
export function slide(value: number, good: number, poor: number): number {
  return Math.min(1, Math.max(0, (poor - value) / (poor - good)));
}

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const worst = (pages: PageFacts[], key: 'responseMs' | 'bytes') => Math.max(...pages.map((p) => p[key]));
const sum = (pages: PageFacts[], pick: (p: PageFacts) => number) => pages.reduce((n, p) => n + pick(p), 0);

export const CHECKS: Check[] = [
  // SEO
  {
    id: 'indexable',
    category: 'seo',
    severity: 'high',
    weight: 5,
    good: 'Pages can be indexed',
    bad: 'Pages are hidden from search engines',
    run: perPage((p) => !p.noindex, (f) => `${plural(f.length, 'page')} with a noindex directive.`),
  },
  {
    id: 'title',
    category: 'seo',
    severity: 'high',
    weight: 4,
    good: 'Every page has a title',
    bad: 'Pages without a title',
    run: perPage((p) => p.title !== null, (f) => `${plural(f.length, 'page')} without a <title>.`),
  },
  {
    id: 'title-length',
    category: 'seo',
    severity: 'low',
    weight: 1,
    good: 'Titles are a sensible length',
    bad: 'Titles are too short or too long',
    run: perPage(
      (p) => p.title === null || (p.title.length >= 15 && p.title.length <= 65),
      (f) => `Search results show roughly 15 to 65 characters. Outside that: ${plural(f.length, 'title')}, for example "${f[0]!.title!.slice(0, 90)}" (${f[0]!.title!.length}).`,
    ),
  },
  {
    id: 'title-unique',
    category: 'seo',
    severity: 'medium',
    weight: 2,
    good: 'Titles are unique',
    bad: 'Pages share the same title',
    run: ({ pages }) => {
      const titles = pages.map((p) => p.title);
      const dupes = pages.filter((p) => p.title && titles.filter((t) => t === p.title).length > 1);
      if (dupes.length === 0) return { score: 1 };
      return {
        score: 1 - dupes.length / pages.length,
        detail: `${dupes.length} pages use a title that also appears elsewhere on the site.`,
        pages: dupes.map((p) => p.url),
      };
    },
  },
  {
    id: 'meta-description',
    category: 'seo',
    severity: 'medium',
    weight: 3,
    good: 'Every page has a meta description',
    bad: 'Missing meta descriptions',
    run: perPage((p) => p.metaDescription !== null, (f) => `${plural(f.length, 'page')} without a meta description.`),
  },
  {
    id: 'canonical',
    category: 'seo',
    severity: 'low',
    weight: 1,
    good: 'Canonical URLs are set',
    bad: 'Missing canonical URLs',
    run: perPage((p) => p.canonical !== null, (f) => `${plural(f.length, 'page')} without a canonical link.`),
  },
  {
    id: 'robots-txt',
    category: 'seo',
    severity: 'low',
    weight: 1,
    good: 'robots.txt is present',
    bad: 'No robots.txt',
    run: siteWide((s) => s.robotsTxt.found, 'No valid file was found at /robots.txt.'),
  },
  {
    id: 'sitemap',
    category: 'seo',
    severity: 'medium',
    weight: 2,
    good: 'XML sitemap is present',
    bad: 'No XML sitemap',
    run: siteWide((s) => s.sitemap.found, 'Neither robots.txt nor /sitemap.xml leads to a valid sitemap.'),
  },
  {
    id: 'structured-data',
    category: 'seo',
    severity: 'medium',
    weight: 2,
    good: 'Structured data is present',
    bad: 'No structured data',
    run: siteWide(
      (s) => s.pages.some((p) => p.schemaTypes.length > 0),
      'No schema.org markup was found on the crawled pages.',
    ),
  },

  // Performance
  {
    id: 'response-time',
    category: 'performance',
    severity: 'high',
    weight: 5,
    good: 'The server responds quickly',
    bad: 'Slow server response',
    run: ({ pages }) => ({
      score: sum(pages, (p) => slide(p.responseMs, 600, 2500)) / pages.length,
      detail: `The slowest page took ${worst(pages, 'responseMs')} ms to start responding. Aim for under 600 ms.`,
      pages: pages.filter((p) => p.responseMs > 600).map((p) => p.url),
    }),
  },
  {
    id: 'page-size',
    category: 'performance',
    severity: 'medium',
    weight: 3,
    good: 'HTML size is reasonable',
    bad: 'Heavy HTML',
    run: ({ pages }) => ({
      score: sum(pages, (p) => slide(p.bytes, 150_000, 1_000_000)) / pages.length,
      detail: `The largest page is ${kb(worst(pages, 'bytes'))} of HTML before images and scripts. Aim for under 146 KB.`,
      pages: pages.filter((p) => p.bytes > 150_000).map((p) => p.url),
    }),
  },
  {
    id: 'compression',
    category: 'performance',
    severity: 'medium',
    weight: 3,
    good: 'Responses are compressed',
    bad: 'Responses are not compressed',
    run: perPage(
      (p) => p.compressed || p.bytes < 1_400,
      (f) => `${plural(f.length, 'page')} sent without gzip or Brotli.`,
    ),
  },
  {
    id: 'blocking-scripts',
    category: 'performance',
    severity: 'medium',
    weight: 2,
    good: 'No pile-up of render-blocking scripts',
    bad: 'Render-blocking scripts',
    run: ({ pages }) => ({
      score: sum(pages, (p) => slide(p.blockingScripts, 1, 8)) / pages.length,
      detail: `Up to ${Math.max(...pages.map((p) => p.blockingScripts))} scripts in <head> load without async or defer.`,
      pages: pages.filter((p) => p.blockingScripts > 1).map((p) => p.url),
    }),
  },

  // Accessibility
  {
    id: 'image-alt',
    category: 'accessibility',
    severity: 'high',
    weight: 4,
    good: 'Images have alt text',
    bad: 'Images without alt text',
    run: ({ pages }) => {
      const total = sum(pages, (p) => p.images.total);
      const missing = sum(pages, (p) => p.images.missingAlt);
      if (missing === 0) return { score: 1 };
      return {
        score: 1 - missing / total,
        detail: `Alt attribute missing on ${missing} of ${total} images.`,
        pages: pages.filter((p) => p.images.missingAlt > 0).map((p) => p.url),
      };
    },
  },
  {
    id: 'viewport',
    category: 'accessibility',
    severity: 'high',
    weight: 3,
    good: 'Pages adapt to mobile screens',
    bad: 'No mobile viewport',
    run: perPage((p) => p.hasViewport, (f) => `${plural(f.length, 'page')} without a viewport meta tag.`),
  },
  {
    id: 'form-labels',
    category: 'accessibility',
    severity: 'medium',
    weight: 2,
    good: 'Form fields are labelled',
    bad: 'Form fields without labels',
    run: perPage(
      (p) => p.unlabelledInputs === 0,
      (f) => `${plural(sum(f, (p) => p.unlabelledInputs), 'field')} without a label a screen reader can announce.`,
    ),
  },
  {
    id: 'html-lang',
    category: 'accessibility',
    severity: 'medium',
    weight: 2,
    good: 'Page language is declared',
    bad: 'Page language is not declared',
    run: perPage((p) => p.lang !== null, (f) => `${plural(f.length, 'page')} without a lang attribute on <html>.`),
  },
  {
    id: 'heading-order',
    category: 'accessibility',
    severity: 'low',
    weight: 1,
    good: 'Headings are in order',
    bad: 'Headings skip levels',
    run: perPage(
      (p) => !p.headings.skipsLevel,
      (f) => `${plural(f.length, 'page')} with a jump in heading levels, for example from h2 to h4.`,
    ),
  },

  // Content
  {
    id: 'h1',
    category: 'content',
    severity: 'medium',
    weight: 3,
    good: 'Each page has one main heading',
    bad: 'Main heading missing or repeated',
    run: perPage((p) => p.headings.h1 === 1, (f) => {
      const none = f.filter((p) => p.headings.h1 === 0).length;
      const many = f.length - none;
      return [none && `${plural(none, 'page')} without an H1`, many && `${plural(many, 'page')} with more than one`]
        .filter(Boolean)
        .join(', ')
        .concat('.');
    }),
  },
  {
    id: 'word-count',
    category: 'content',
    severity: 'medium',
    weight: 2,
    good: 'Pages have enough text',
    bad: 'Thin content',
    run: perPage(
      (p) => p.wordCount >= 150,
      (f) => `${plural(f.length, 'page')} with fewer than 150 words in the HTML. If the text is rendered by JavaScript, crawlers may miss it.`,
    ),
  },
  {
    id: 'broken-links',
    category: 'content',
    severity: 'high',
    weight: 3,
    good: 'No broken internal links in the sample',
    bad: 'Broken internal links',
    run: ({ links }) => {
      if (links.broken.length === 0) return { score: 1 };
      return {
        // Even one dead link is worth noticing, so the penalty is steeper than the plain ratio.
        score: Math.max(0, 1 - (3 * links.broken.length) / links.checked),
        detail: `Broken: ${links.broken.length} of ${links.checked} sampled links.`,
        pages: links.broken.map((l) => l.url),
      };
    },
  },

  // Security
  {
    id: 'https',
    category: 'security',
    severity: 'high',
    weight: 5,
    good: 'The site uses HTTPS',
    bad: 'The site is not on HTTPS',
    run: siteWide((s) => s.finalUrl.startsWith('https:'), 'Visitors end up on an unencrypted http:// address.'),
  },
  {
    id: 'mixed-content',
    category: 'security',
    severity: 'medium',
    weight: 2,
    good: 'No insecure resources',
    bad: 'Insecure resources on secure pages',
    run: perPage(
      (p) => p.insecureResources === 0,
      (f) => `${plural(sum(f, (p) => p.insecureResources), 'resource')} loaded over http://.`,
    ),
  },
];
