import type { AuditReport, Category } from '../audit/types.js';
import type { Analysis, Suggestion } from './types.js';

/**
 * Stand-in for the model when no key is configured, so the app runs with zero
 * setup. The dashboard labels these as rule-based.
 */
const FIXES: Record<string, string> = {
  indexable: 'Remove the noindex value from the robots meta tag or X-Robots-Tag header on pages that should appear in search.',
  title: 'Give each page a <title> that names the page first and the business second.',
  'title-length': 'Rewrite the titles to roughly 15 to 65 characters, with the important words first.',
  'title-unique': 'Write a separate title for each page that says what is different about it.',
  'meta-description': 'Add a meta description of one or two sentences to each page listed in the report.',
  canonical: 'Add <link rel="canonical"> with the preferred address of each page.',
  'robots-txt': 'Add a robots.txt file at the root of the site and point it to your sitemap.',
  sitemap: 'Generate a sitemap.xml, reference it from robots.txt and submit it in Google Search Console.',
  'structured-data': 'Add schema.org JSON-LD to the homepage, starting with Organization or LocalBusiness.',
  'response-time': 'Cache rendered pages or put a CDN in front of the site, then look at slow database queries.',
  'page-size': 'Move inline scripts, styles and data out of the HTML and paginate long lists.',
  compression: 'Turn on Brotli or gzip for HTML on the web server or CDN.',
  'blocking-scripts': 'Add defer to scripts in <head>, and remove the ones that are no longer used.',
  'image-alt': 'Describe each meaningful image in its alt attribute. Use alt="" for purely decorative ones.',
  viewport: 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> to every page.',
  'form-labels': 'Connect a <label> to every form field. A placeholder does not count as a label.',
  'html-lang': 'Set the lang attribute on the <html> element, for example lang="en".',
  'heading-order': 'Use heading levels in order and style them with CSS instead of picking a level by size.',
  h1: 'Keep exactly one H1 per page that states what the page is about.',
  'word-count': 'Add useful text to thin pages, and make sure it is in the server-rendered HTML.',
  'broken-links': 'Fix or remove the broken links, or redirect the old addresses to their replacements.',
  https: 'Install a free certificate from Let’s Encrypt and redirect all http:// traffic to https://.',
  'mixed-content': 'Change the http:// addresses of images, scripts and styles to https://.',
};

const CATEGORY: Record<Category, Suggestion['category']> = {
  seo: 'seo',
  performance: 'speed',
  accessibility: 'accessibility',
  content: 'content',
  security: 'seo',
};

export function suggestFromRules(report: AuditReport): Analysis {
  const suggestions = report.issues.slice(0, 8).map((issue) => ({
    title: issue.title,
    category: CATEGORY[issue.category],
    priority: issue.severity,
    why: issue.detail,
    how: FIXES[issue.id] ?? 'Review the pages listed in the report.',
    issueIds: [issue.id],
  }));
  const first = suggestions[0];
  return {
    summary: first
      ? `The site scores ${report.overallScore} out of 100 with ${report.issues.length} open issues. Start with: ${first.title.toLowerCase()}.`
      : `The site scores ${report.overallScore} out of 100 and passed every check.`,
    suggestions,
  };
}
