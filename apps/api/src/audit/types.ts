export type Category = 'seo' | 'performance' | 'accessibility' | 'content' | 'security';
export type Severity = 'high' | 'medium' | 'low';

export interface PageFacts {
  url: string;
  status: number;
  responseMs: number;
  bytes: number;
  compressed: boolean;
  title: string | null;
  metaDescription: string | null;
  canonical: string | null;
  noindex: boolean;
  lang: string | null;
  hasViewport: boolean;
  headings: { h1: number; total: number; skipsLevel: boolean };
  images: { total: number; missingAlt: number };
  unlabelledInputs: number;
  wordCount: number;
  blockingScripts: number;
  insecureResources: number;
  schemaTypes: string[];
}

export interface PageSpeed {
  status: 'ok' | 'not_configured' | 'failed';
  score?: number;
  lcpMs?: number;
  cls?: number;
  tbtMs?: number;
}

/** Everything the crawler saw. Checks are pure functions of this. */
export interface CrawlResult {
  requestedUrl: string;
  finalUrl: string;
  pages: PageFacts[];
  failedPages: { url: string; reason: string }[];
  robotsTxt: { found: boolean };
  sitemap: { found: boolean; url: string | null };
  links: { checked: number; broken: { url: string; status: number }[] };
}

export interface Issue {
  id: string;
  category: Category;
  severity: Severity;
  title: string;
  detail: string;
  pages: string[];
}

export interface AuditReport extends CrawlResult {
  generatedAt: string;
  overallScore: number;
  categories: Record<Category, number>;
  issues: Issue[];
  passed: { id: string; category: Category; title: string }[];
  pageSpeed: PageSpeed;
}
