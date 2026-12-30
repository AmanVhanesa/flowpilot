import Link from 'next/link';
import { DateTime } from '@/components/DateTime';
import { ScoreCard } from '@/components/ScoreCard';
import { buttonClass, Note, Spinner } from '@/components/ui';
import { pathOf } from '@/lib/format';
import type { Report, RunDetail, Severity } from '@/lib/types';

export function ReportView({ run }: { run: RunDetail }) {
  const { report } = run;
  if (!report) return <NoReport run={run} />;

  return (
    <div className="space-y-12">
      <div>
        <ScoreCard score={report.overallScore} categories={report.categories} />
        <p className="mt-3 text-sm text-muted">
          Audited <DateTime value={run.createdAt} />, {report.pages.length}{' '}
          {report.pages.length === 1 ? 'page' : 'pages'} crawled
        </p>
      </div>
      <Suggestions run={run} />
      <Issues report={report} />
      <Speed report={report} />
      <Pages report={report} />
      {report.passed.length > 0 && (
        <details>
          <summary className="text-xl font-semibold">Passed checks ({report.passed.length})</summary>
          <ul className="mt-4 gap-x-8 sm:columns-2">
            {report.passed.map((check) => (
              <li key={check.id} className="border-b border-line py-2">
                {check.title}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function NoReport({ run }: { run: RunDetail }) {
  if (run.status === 'failed') {
    return (
      <Note tone="bad">
        <p className="font-semibold">This audit failed</p>
        <p>{run.error}</p>
      </Note>
    );
  }
  if (run.status === 'retrying') {
    return (
      <Note tone="warn">
        <p className="font-semibold">The last attempt did not work</p>
        <p>
          {run.error}.{' '}
          {run.retryAt && (
            <>
              Next try <DateTime value={run.retryAt} />.
            </>
          )}
        </p>
      </Note>
    );
  }
  return (
    <div className="rounded-lg bg-wash px-6 py-16 text-center">
      <p className="inline-flex items-center gap-3 text-xl font-semibold">
        <Spinner />
        {run.status === 'running' ? 'Auditing your website' : 'Your audit is next in line'}
      </p>
      <p className="mt-2 text-muted">Usually done within a minute. You can leave this page, it runs in the background.</p>
    </div>
  );
}

const PRIORITY: Record<Severity, { label: string; tone: string }> = {
  high: { label: 'High', tone: 'bg-bad-wash text-bad' },
  medium: { label: 'Medium', tone: 'bg-warn-wash text-warn' },
  low: { label: 'Low', tone: 'bg-wash text-muted' },
};

function Level({ value }: { value: Severity }) {
  const { label, tone } = PRIORITY[value];
  return (
    <span className={`w-18 shrink-0 self-start rounded px-2 py-0.5 text-center text-sm font-medium ${tone}`}>
      {label}
      <span className="sr-only"> priority</span>
    </span>
  );
}

const TOPIC = { seo: 'SEO', speed: 'Speed', accessibility: 'Accessibility', content: 'Content' };

function Suggestions({ run }: { run: RunDetail }) {
  const { ai } = run;
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">What to update</h2>
      {ai.status === 'done' ? (
        <>
          <p className="mb-5 max-w-prose text-lg">{ai.summary}</p>
          <ol className="divide-y divide-line border-y border-line">
            {ai.suggestions.map((item) => (
              <li key={item.title} className="flex flex-col gap-3 py-5 sm:flex-row sm:gap-5">
                <Level value={item.priority} />
                <div className="min-w-0">
                  <h3 className="font-semibold">
                    {item.title} <span className="font-normal text-muted">({TOPIC[item.category]})</span>
                  </h3>
                  <p className="mt-1 max-w-prose break-words text-muted">{item.why}</p>
                  <p className="mt-2 max-w-prose break-words">{item.how}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-muted">
            {ai.model === 'built-in rules'
              ? 'Written by built-in rules, because no AI model is configured on this server.'
              : `Written by an AI model (${ai.model}) from the audit report. Check before you change anything important.`}
          </p>
        </>
      ) : ai.status === 'not_in_plan' ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-teal-wash p-5">
          <p className="max-w-md">
            On Pro and Business, an AI model turns this report into a list of concrete changes. Upgrade and we add it to
            this report.
          </p>
          <Link href="/billing" className={buttonClass()}>
            See plans
          </Link>
        </div>
      ) : ai.status === 'failed' ? (
        <Note tone="warn">
          The AI step did not work this time: {ai.error}. The report below is complete, and the next audit tries again.
        </Note>
      ) : (
        <Note>
          <span className="inline-flex items-center gap-3">
            <Spinner />
            {run.retryAt ? `${ai.error ?? 'The AI model is busy'}. Trying again shortly.` : 'Reading the report and writing suggestions'}
          </span>
        </Note>
      )}
    </section>
  );
}

function Issues({ report }: { report: Report }) {
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Issues found ({report.issues.length})</h2>
      {report.issues.length === 0 ? (
        <Note>Every check passed.</Note>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {report.issues.map((issue) => (
            <li key={issue.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:gap-5">
              <Level value={issue.severity} />
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{issue.title}</h3>
                <p className="break-words text-muted">{issue.detail}</p>
                {issue.pages.length > 0 && (
                  <details className="mt-1">
                    <summary className="py-1 text-teal">
                      {issue.pages.length === 1 ? 'Show page' : `Show ${issue.pages.length} pages`}
                    </summary>
                    <ul className="mt-1 space-y-1">
                      {issue.pages.map((url) => (
                        <li key={url} className="break-all">
                          <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="underline">
                            {url}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Speed({ report }: { report: Report }) {
  const { pageSpeed: ps } = report;
  if (ps.status === 'not_configured') return null;
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Core Web Vitals</h2>
      {ps.status === 'failed' ? (
        <Note tone="warn">PageSpeed Insights did not answer, so the speed score uses our own checks only.</Note>
      ) : (
        <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          <Metric name="Lighthouse, mobile" value={ps.score?.toString()} />
          <Metric name="Largest paint" value={ps.lcpMs && `${(ps.lcpMs / 1000).toFixed(1)} s`} />
          <Metric name="Layout shift" value={ps.cls?.toFixed(2)} />
          <Metric name="Blocking time" value={ps.tbtMs !== undefined && `${Math.round(ps.tbtMs)} ms`} />
        </dl>
      )}
    </section>
  );
}

function Metric({ name, value }: { name: string; value: string | number | false | undefined }) {
  return (
    <div>
      <dt className="text-sm text-muted">{name}</dt>
      <dd className="text-2xl font-semibold tabular-nums">{value || 'n/a'}</dd>
    </div>
  );
}

function Pages({ report }: { report: Report }) {
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Pages crawled</h2>
      <table className="w-full table-fixed text-left">
        <thead className="border-b border-ink text-sm">
          <tr>
            <th className="py-2 font-medium">Page</th>
            <th className="w-20 py-2 text-right font-medium sm:w-28">Response</th>
            <th className="w-20 py-2 text-right font-medium sm:w-28">HTML</th>
          </tr>
        </thead>
        <tbody>
          {report.pages.map((page) => (
            <tr key={page.url} className="border-b border-line align-top">
              <td className="py-2.5 pr-4">
                <span className="block truncate">{page.title ?? 'No title'}</span>
                <span className="block truncate text-sm text-muted">{pathOf(page.url)}</span>
              </td>
              <td className="py-2.5 text-right tabular-nums">{page.responseMs} ms</td>
              <td className="py-2.5 text-right tabular-nums">{Math.round(page.bytes / 1024)} KB</td>
            </tr>
          ))}
          {report.failedPages.map((page) => (
            <tr key={page.url} className="border-b border-line">
              <td className="truncate py-2.5 pr-4">{pathOf(page.url)}</td>
              <td colSpan={2} className="py-2.5 text-right text-bad">
                {page.reason}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
