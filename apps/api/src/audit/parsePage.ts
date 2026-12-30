import * as cheerio from 'cheerio';
import type { PageFacts } from './types.js';

/** Plain data only, because it crosses into a worker thread. */
export interface PageSource {
  url: string;
  status: number;
  responseMs: number;
  bytes: number;
  body: string;
  contentEncoding: string;
  robotsHeader: string;
}

export interface ParsedPage {
  facts: PageFacts;
  links: string[];
}

/** Call this through parseSafely() for anything that came from the internet. */
export function parsePage(res: PageSource): ParsedPage {
  const $ = cheerio.load(res.body);
  const text = (selector: string) => $(selector).first().text().replace(/\s+/g, ' ').trim() || null;
  const attr = (selector: string, name: string) => $(selector).first().attr(name)?.trim() || null;

  // Everything that needs the original markup is read before scripts are stripped below.
  const schemaTypes = findSchemaTypes($);
  const levels = $('h1,h2,h3,h4,h5,h6').get().map((el) => Number(el.tagName[1]));
  const images = $('img').get().filter((el) => !isHidden($, el));
  const secure = res.url.startsWith('https:');

  const facts: PageFacts = {
    url: res.url,
    status: res.status,
    responseMs: res.responseMs,
    bytes: res.bytes,
    compressed: /gzip|br|zstd|deflate/.test(res.contentEncoding),
    title: text('head > title') ?? text('title'),
    metaDescription: attr('meta[name="description" i]', 'content'),
    canonical: attr('link[rel="canonical" i]', 'href'),
    noindex:
      /noindex/i.test(attr('meta[name="robots" i]', 'content') ?? '') ||
      /noindex/i.test(res.robotsHeader),
    lang: attr('html', 'lang'),
    hasViewport: $('meta[name="viewport" i]').length > 0,
    headings: {
      h1: levels.filter((l) => l === 1).length,
      total: levels.length,
      skipsLevel: levels.some((level, i) => i > 0 && level > levels[i - 1]! + 1),
    },
    images: {
      total: images.length,
      // alt="" is a valid way to mark a decorative image, a missing attribute is not.
      missingAlt: images.filter((el) => $(el).attr('alt') === undefined).length,
    },
    unlabelledInputs: countUnlabelledInputs($),
    blockingScripts: $('head script[src]:not([async]):not([defer]):not([type="module"])').length,
    insecureResources: secure ? $('img[src^="http:"],script[src^="http:"],link[rel="stylesheet"][href^="http:"],iframe[src^="http:"]').length : 0,
    schemaTypes,
    wordCount: 0,
  };

  const base = new URL(attr('base[href]', 'href') ?? '', res.url);
  const links = $('a[href]')
    .get()
    .map((el) => resolveLink($(el).attr('href')!, base))
    .filter((href): href is string => href !== null);

  $('script,style,noscript,template,svg').remove();
  facts.wordCount = $('body').text().split(/\s+/).filter(Boolean).length;

  return { facts, links: [...new Set(links)] };
}

function resolveLink(href: string, base: URL): string | null {
  try {
    const url = new URL(href, base);
    if (!url.protocol.startsWith('http')) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

type Doc = cheerio.CheerioAPI;
type El = Parameters<Doc>[0];

const isHidden = ($: Doc, el: El) =>
  $(el).attr('aria-hidden') === 'true' || ['presentation', 'none'].includes($(el).attr('role') ?? '');

function countUnlabelledInputs($: Doc): number {
  const labelled = new Set($('label[for]').get().map((el) => $(el).attr('for')));
  return $('input,select,textarea')
    .get()
    .filter((el) => {
      const node = $(el);
      if (['hidden', 'submit', 'button', 'reset', 'image'].includes(node.attr('type') ?? '')) return false;
      if (node.attr('aria-label') || node.attr('aria-labelledby') || node.attr('title')) return false;
      return !labelled.has(node.attr('id')) && node.closest('label').length === 0;
    }).length;
}

function findSchemaTypes($: Doc): string[] {
  const types = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node !== 'object' || node === null) return;
    const item = node as Record<string, unknown>;
    for (const type of [item['@type']].flat()) if (typeof type === 'string') types.add(type);
    visit(item['@graph']);
  };

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      visit(JSON.parse($(el).text()));
    } catch {
      // Invalid JSON-LD is ignored by search engines too, so it counts as absent.
    }
  });
  $('[itemscope][itemtype*="schema.org"]').each((_, el) => {
    const type = $(el).attr('itemtype')?.split('/').pop();
    if (type) types.add(type);
  });
  return [...types].slice(0, 20);
}
