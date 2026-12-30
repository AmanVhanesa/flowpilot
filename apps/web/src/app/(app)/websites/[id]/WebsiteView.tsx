'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { DateTime } from '@/components/DateTime';
import { Button, Note, Skeleton } from '@/components/ui';
import { api, fetcher, messageOf } from '@/lib/api';
import { intervalName } from '@/lib/format';
import { isInProgress, type Plan, type RunDetail, type RunPage, type WebsiteDetail } from '@/lib/types';
import { EditWebsite } from './EditWebsite';
import { ReportView } from './ReportView';
import { RunHistory } from './RunHistory';
import { ScoreTrend } from './ScoreTrend';

interface Props {
  plan: Plan;
  initialWebsite: WebsiteDetail;
  initialRuns: RunPage;
}

export function WebsiteView({ plan, initialWebsite, initialRuns }: Props) {
  const { id } = initialWebsite;
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Page 1 drives the header and the default report. It polls quickly while an audit is in progress.
  const { data: latest = initialRuns, mutate: reloadRuns } = useSWR<RunPage>(`/websites/${id}/runs?page=1`, fetcher, {
    fallbackData: initialRuns,
    refreshInterval: (data) => (isInProgress(data?.runs[0]) ? 2500 : 60_000),
  });
  const newest = latest.runs[0];
  const busy = isInProgress(newest);

  const { data: site = { website: initialWebsite }, mutate: reloadSite } = useSWR<{ website: WebsiteDetail }>(
    `/websites/${id}`,
    fetcher,
    { fallbackData: { website: initialWebsite }, refreshInterval: busy ? 5000 : 60_000 },
  );
  const { website } = site;

  const history = useSWR<RunPage>(page > 1 ? `/websites/${id}/runs?page=${page}` : null, fetcher, {
    keepPreviousData: true,
  });
  const shown = page > 1 ? history.data : latest;

  // Until someone picks a run, show the newest one that has something to show.
  const selectedId = picked ?? (latest.runs.find((r) => r.overallScore !== null || !isInProgress(r)) ?? newest)?.id;
  const selected = [...latest.runs, ...(shown?.runs ?? [])].find((r) => r.id === selectedId);
  // The status is part of the key, so the report reloads as the run moves along.
  const detail = useSWR<{ run: RunDetail }>(
    selectedId ? [`/runs/${selectedId}`, selected?.status] : null,
    ([path]: [string]) => fetcher(path),
    { keepPreviousData: true, revalidateOnFocus: false },
  );
  const run = detail.data?.run.id === selectedId ? detail.data?.run : undefined;

  async function runNow() {
    setStarting(true);
    setActionError(null);
    try {
      await api('POST', `/websites/${id}/runs`);
      setPicked(null);
      setPage(1);
      await Promise.all([reloadRuns(), reloadSite()]);
    } catch (err) {
      setActionError(messageOf(err));
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <Link href="/websites" className="text-teal underline">
        All websites
      </Link>
      <div className="mt-3 mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight break-words">{website.name}</h1>
          <a href={website.url} target="_blank" rel="noopener noreferrer" className="break-all text-teal underline">
            {website.url}
          </a>
          <p className="mt-1 text-muted">
            {website.status === 'active' ? (
              <>
                {intervalName(website.intervalMinutes)}, next audit <DateTime value={website.nextRunAt} />
              </>
            ) : (
              'Scheduled audits are paused'
            )}
          </p>
        </div>
        <div className="flex flex-col gap-1.5 sm:items-end">
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button
              onClick={runNow}
              busy={starting || busy}
              disabled={website.status === 'paused' || Boolean(website.manualRunAt)}
            >
              {busy ? 'Audit in progress' : 'Run audit now'}
            </Button>
          </div>
          {website.manualRunAt && !busy && website.status === 'active' && (
            <p className="text-sm text-muted">
              Available again <DateTime value={website.manualRunAt} />
            </p>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-6">
          <Note tone="bad">{actionError}</Note>
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12">
        <div className="min-w-0">
          {detail.error ? (
            <Note tone="bad">
              {messageOf(detail.error)}{' '}
              <button type="button" className="font-medium underline" onClick={() => detail.mutate()}>
                Try again
              </button>
            </Note>
          ) : run ? (
            <ReportView run={run} />
          ) : selectedId ? (
            <ReportSkeleton />
          ) : (
            <Note>The first audit has not started yet. This page updates by itself.</Note>
          )}
        </div>
        <aside className="min-w-0 space-y-10">
          <ScoreTrend runs={latest.runs} />
          <RunHistory
            data={shown}
            error={page > 1 && Boolean(history.error)}
            selectedId={selectedId}
            onSelect={setPicked}
            page={page}
            onPage={setPage}
          />
        </aside>
      </div>

      {editing && (
        <EditWebsite
          plan={plan}
          website={website}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            void reloadSite();
          }}
        />
      )}
    </>
  );
}

function ReportSkeleton() {
  return (
    <div role="status" aria-label="Loading report">
      <Skeleton className="mb-8 h-44" />
      <Skeleton className="mb-3 h-24" />
      <Skeleton className="h-24" />
    </div>
  );
}
