import { config } from '../config.js';
import { AuditError } from './errors.js';
import { assertCrawlable, request } from './http.js';

/** Checks a URL before it is saved and returns the address to store. */
export async function probeWebsite(input: string): Promise<string> {
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(input.trim());
  const url = parseUrl(hasScheme ? input.trim() : `https://${input.trim()}`);

  try {
    return await tryUrl(url);
  } catch (err) {
    // Someone typing "example.com" shouldn't have to know the site is http-only.
    const worthRetrying = err instanceof AuditError && ['network', 'tls', 'timeout'].includes(err.code);
    if (hasScheme || !worthRetrying) throw err;
    url.protocol = 'http:';
    return tryUrl(url);
  }
}

function parseUrl(value: string): URL {
  if (!URL.canParse(value)) throw new AuditError('invalid_url', 'That is not a valid website address');
  const url = new URL(value);
  assertCrawlable(url);
  if (!url.hostname.includes('.') && !config.CRAWLER_ALLOW_PRIVATE_NETWORK) {
    throw new AuditError('invalid_url', 'Enter a full domain, for example example.com');
  }
  url.hash = '';
  url.search = '';
  return url;
}

async function tryUrl(url: URL): Promise<string> {
  const res = await request(url.href, { maxBytes: 50_000 });
  if (res.status === 404 || res.status === 410 || res.status >= 500) {
    throw new AuditError('http_error', `${url.host} is reachable but answered with HTTP ${res.status}`);
  }
  // 401/403/429 still prove that the site is live, so those are accepted here.

  const final = new URL(res.url);
  const bare = (host: string) => host.replace(/^www\./, '');
  if (bare(final.host) !== bare(url.host)) return url.href;
  // Same site, tidier address: keep the https/www form it redirected to.
  url.protocol = final.protocol;
  url.host = final.host;
  return url.href;
}
