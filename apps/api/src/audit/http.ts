import type { LookupAddress, LookupOptions } from 'node:dns';
import dns from 'node:dns/promises';
import type { LookupFunction } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch } from 'undici';
import { config } from '../config.js';
import { AuditError } from './errors.js';

export const USER_AGENT = `FlowPilotBot/1.0 (+${config.WEB_ORIGIN}/bot; website audit requested by the site owner)`;
/** The name site owners can use in robots.txt. */
export const ROBOTS_AGENT = 'FlowPilotBot';

const MAX_REDIRECTS = 5;
const allowPrivate = config.CRAWLER_ALLOW_PRIVATE_NETWORK;

/** Only globally routable addresses. Covers loopback, RFC 1918, link-local (cloud metadata), CGNAT, etc. */
export function isPublicAddress(ip: string): boolean {
  return ipaddr.isValid(ip) && ipaddr.process(ip).range() === 'unicast';
}

/**
 * Resolves through the operating system, like any other program would. Its cache
 * can hold a stale "no such domain", so that one answer is confirmed with the
 * DNS servers directly before we tell someone their website doesn't exist.
 */
async function resolve(hostname: string, options: LookupOptions): Promise<LookupAddress[]> {
  try {
    return await dns.lookup(hostname, { ...options, all: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOTFOUND') throw err;
    const [v4, v6] = await Promise.allSettled([dns.resolve4(hostname), dns.resolve6(hostname)]);
    const found = [
      ...(v4.status === 'fulfilled' ? v4.value.map((address) => ({ address, family: 4 })) : []),
      ...(v6.status === 'fulfilled' ? v6.value.map((address) => ({ address, family: 6 })) : []),
    ];
    if (found.length > 0) return found;
    throw err;
  }
}

/**
 * The address check runs inside the socket's own DNS lookup, so the address we
 * approve is the address we connect to. Checking first and fetching afterwards
 * would leave a window for DNS rebinding.
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, options).then(
    (addresses) => {
      const first = addresses[0];
      if (!first || (!allowPrivate && addresses.some((a) => !isPublicAddress(a.address)))) {
        callback(new AuditError('private_address', `${hostname} points to a private network address`), '', 0);
      } else if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    },
    (err) => callback(err, '', 0),
  );
};

const agent = new Agent({ connect: { lookup: guardedLookup, timeout: 8_000 } });

export function assertCrawlable(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AuditError('invalid_url', 'Only http and https addresses can be audited');
  }
  if (url.username || url.password) {
    throw new AuditError('invalid_url', 'Remove the username and password from the address');
  }
  if (allowPrivate) return;
  if (url.port) throw new AuditError('invalid_url', 'Custom ports are not supported');
  // IP literals never reach the DNS lookup, so they are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(host) && !isPublicAddress(host)) {
    throw new AuditError('private_address', `${host} is a private network address`);
  }
}

export interface HttpResult {
  url: string;
  status: number;
  headers: Headers;
  body: string;
  bytes: number;
  /** Time until response headers arrived, for the final hop only. */
  responseMs: number;
}

interface GetOptions {
  method?: 'GET' | 'HEAD';
  timeoutMs?: number;
  maxBytes?: number;
}

export async function request(
  target: string,
  { method = 'GET', timeoutMs = 10_000, maxBytes = 3_000_000 }: GetOptions = {},
): Promise<HttpResult> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = new URL(target);

  try {
    // Redirects are followed by hand so every hop goes through assertCrawlable.
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      assertCrawlable(url);
      const started = performance.now();
      const res = await fetch(url, {
        method,
        dispatcher: agent,
        redirect: 'manual',
        signal,
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      });
      const responseMs = Math.round(performance.now() - started);

      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel();
        url = new URL(location, url);
        continue;
      }

      const { text, bytes } = await readCapped(res.body, maxBytes);
      return {
        url: url.href,
        status: res.status,
        headers: res.headers as unknown as Headers,
        body: text,
        bytes,
        responseMs,
      };
    }
  } catch (err) {
    throw toAuditError(err, url);
  }
  throw new AuditError('too_many_redirects', `${target} redirects more than ${MAX_REDIRECTS} times`);
}

async function readCapped(body: AsyncIterable<Uint8Array> | null, maxBytes: number) {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  if (body) {
    for await (const chunk of body) {
      chunks.push(chunk);
      bytes += chunk.byteLength;
      if (bytes >= maxBytes) break; // leaving the loop cancels the stream
    }
  }
  return { text: Buffer.concat(chunks).toString('utf8'), bytes };
}

function toAuditError(err: unknown, url: URL): AuditError {
  if (err instanceof AuditError) return err;
  const e = err as Error & { cause?: unknown };
  if (e.cause instanceof AuditError) return e.cause;
  if (e.name === 'TimeoutError' || e.name === 'AbortError') {
    return new AuditError('timeout', `${url.host} took too long to respond`, true);
  }

  const code = (e.cause as { code?: string } | undefined)?.code ?? '';
  if (code === 'ENOTFOUND') {
    return new AuditError('dns_not_found', `The domain ${url.hostname} does not exist`);
  }
  if (code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT') {
    return new AuditError('timeout', `${url.host} took too long to respond`, true);
  }
  if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) {
    return new AuditError('tls', `${url.host} has an invalid HTTPS certificate (${code})`);
  }
  return new AuditError('network', `Could not connect to ${url.host}${code ? ` (${code})` : ''}`, true);
}
