'use client';

import Link from 'next/link';
import { useState } from 'react';
import useSWR from 'swr';
import { DateTime } from '@/components/DateTime';
import { RunState } from '@/components/RunState';
import { Button, buttonClass, Note, PageTitle, Spinner } from '@/components/ui';
import { api, fetcher, messageOf } from '@/lib/api';
import { intervalName, websitesAllowed } from '@/lib/format';
import { isInProgress, type Plan, type WebsiteWithRun } from '@/lib/types';
import { AddWebsite, type NewWebsite } from './AddWebsite';

interface List {
  websites: WebsiteWithRun[];
}

export function WebsiteList({ plan, initial }: { plan: Plan; initial: List }) {
  const { data = initial, error, mutate } = useSWR<List>('/websites', fetcher, {
    fallbackData: initial,
    refreshInterval: (latest) => (latest?.websites.some((w) => isInProgress(w.latestRun)) ? 3000 : 60_000),
  });
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [toggleError, setToggleError] = useState<string | null>(null);

  const { websites } = data;
  const isFull = plan.maxWebsites !== null && websites.length >= plan.maxWebsites;
  const pausedByPlan = websites.filter((w) => w.pausedBy === 'plan').length;

  async function add(input: NewWebsite) {
    setPending(input.url);
    try {
      const { website } = await api<{ website: WebsiteWithRun }>('POST', '/websites', input);
      await mutate({ websites: [...websites, website] });
      setAdding(false);
    } finally {
      setPending(null);
    }
  }

  async function toggle(website: WebsiteWithRun) {
    const status = website.status === 'active' ? 'paused' : 'active';
    const withStatus = (changed: Partial<WebsiteWithRun>) => (current: List = data) => ({
      websites: current.websites.map((w) => (w.id === website.id ? { ...w, ...changed } : w)),
    });
    setToggleError(null);
    try {
      // Flip the switch at once, and flip it back if the server refuses.
      await mutate(
        async (current) => {
          const { website: saved } = await api<{ website: WebsiteWithRun }>('PATCH', `/websites/${website.id}`, { status });
          return withStatus(saved)(current);
        },
        { optimisticData: withStatus({ status }), rollbackOnError: true, revalidate: false },
      );
    } catch (err) {
      setToggleError(messageOf(err));
    }
  }

  return (
    <>
      <PageTitle action={!isFull && websites.length > 0 && <Button onClick={() => setAdding(true)}>Add website</Button>}>
        Websites
      </PageTitle>

      <div className="mb-6 space-y-3 empty:hidden">
        {error && <Note tone="warn">Could not refresh the list. Showing the last known state.</Note>}
        {toggleError && <Note tone="bad">{toggleError}</Note>}
        {pausedByPlan > 0 && (
          <Note tone="warn">
            {pausedByPlan === 1 ? '1 website is' : `${pausedByPlan} websites are`} paused because the {plan.name} plan
            covers {websitesAllowed(plan.maxWebsites).toLowerCase()}. To audit a different one, pause the active website
            first.{' '}
            <Link href="/billing" className="font-medium underline">
              Change plan
            </Link>
          </Note>
        )}
      </div>

      {websites.length === 0 && !pending ? (
        <div className="rounded-lg border border-dashed border-[#8b929c] px-6 py-16 text-center">
          <h2 className="text-xl font-semibold">Add your first website</h2>
          <p className="mx-auto mt-2 mb-6 max-w-md text-muted">
            We check that it is live, run the first audit right away, and repeat it on the schedule you choose.
          </p>
          <Button onClick={() => setAdding(true)}>Add website</Button>
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {websites.map((website) => (
            <Row key={website.id} website={website} onToggle={() => toggle(website)} />
          ))}
          {pending && (
            <li className="flex items-center gap-3 py-5 text-muted">
              <Spinner />
              <span className="min-w-0 truncate">Checking that {pending} is live</span>
            </li>
          )}
        </ul>
      )}

      {isFull && websites.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-wash p-5">
          <p>
            You are using all of your plan: {websitesAllowed(plan.maxWebsites).toLowerCase()} on {plan.name}.
          </p>
          <Link href="/billing" className={buttonClass('secondary')}>
            See plans
          </Link>
        </div>
      )}

      {adding && <AddWebsite plan={plan} onAdd={add} onClose={() => setAdding(false)} />}
    </>
  );
}

function Row({ website, onToggle }: { website: WebsiteWithRun; onToggle: () => void }) {
  const { latestRun: run } = website;
  const active = website.status === 'active';
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-4 py-4 sm:grid-cols-[3.25rem_minmax(0,2fr)_minmax(0,1.4fr)_auto]">
      <span className={`text-3xl font-semibold tabular-nums ${run?.overallScore == null ? 'text-line' : ''}`}>
        {run?.overallScore ?? '–'}
        <span className="sr-only"> out of 100</span>
      </span>
      <div className="min-w-0">
        <Link href={`/websites/${website.id}`} className="font-semibold hover:underline">
          {website.name}
        </Link>
        <p className="truncate text-sm text-muted">{website.url}</p>
      </div>
      <div className="col-start-2 mt-1 min-w-0 text-sm sm:col-start-auto sm:mt-0">
        {run && isInProgress(run) ? (
          <RunState run={run} />
        ) : run?.status === 'failed' ? (
          <p className="text-bad">Last audit failed: {run.error}</p>
        ) : null}
        <p className="text-muted">
          {active ? (
            <>
              {intervalName(website.intervalMinutes)}, next <DateTime value={website.nextRunAt} />
            </>
          ) : website.pausedBy === 'plan' ? (
            'Paused by your plan'
          ) : (
            'Paused'
          )}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={active}
        aria-label={`Scheduled audits for ${website.name}`}
        onClick={onToggle}
        className="col-start-3 row-start-1 grid h-11 w-12 place-items-center sm:col-start-4"
      >
        <span className={`h-6 w-11 rounded-full p-0.5 transition-colors ${active ? 'bg-teal' : 'bg-[#8b929c]'}`}>
          <span className={`block size-5 rounded-full bg-white transition-transform ${active ? 'translate-x-5' : ''}`} />
        </span>
      </button>
    </li>
  );
}
