import { Worker } from 'node:worker_threads';
import { AuditError } from './errors.js';
import type { HttpResult } from './http.js';
import type { PageSource, ParsedPage } from './parsePage.js';

const TIME_LIMIT_MS = 10_000;

// Running from source (dev, tests) the worker is a .ts file and needs the tsx loader.
const fromSource = import.meta.url.endsWith('.ts');
const entry = new URL(fromSource ? './parseWorker.ts' : './parseWorker.js', import.meta.url);

/**
 * Parses a page in a thread of its own. We parse whatever a website sends, and
 * a page crafted to hang or crash the HTML parser should only cost us that one
 * thread, not the process that also serves the API.
 */
export function parseSafely(res: HttpResult): Promise<ParsedPage> {
  const { url, status, responseMs, bytes, body, headers } = res;
  const workerData: PageSource = {
    url,
    status,
    responseMs,
    bytes,
    body,
    contentEncoding: headers.get('content-encoding') ?? '',
    robotsHeader: headers.get('x-robots-tag') ?? '',
  };

  return new Promise((resolve, reject) => {
    const fail = () => reject(new AuditError('unparseable', `The HTML of ${url} is too complex to analyse`));
    const worker = new Worker(entry, {
      workerData,
      execArgv: fromSource ? ['--import', 'tsx'] : [],
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    const timer = setTimeout(() => {
      void worker.terminate();
      fail();
    }, TIME_LIMIT_MS);

    worker.once('message', resolve);
    worker.once('error', fail);
    worker.once('exit', () => {
      clearTimeout(timer);
      fail(); // no effect if a result already arrived
    });
  });
}
