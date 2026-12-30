import { DateTime } from '@/components/DateTime';
import { RunState } from '@/components/RunState';
import { Note, Skeleton } from '@/components/ui';
import { Pager } from '@/components/Pager';
import type { RunPage } from '@/lib/types';

interface Props {
  data: RunPage | undefined;
  error: boolean;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  page: number;
  onPage: (page: number) => void;
}

export function RunHistory({ data, error, selectedId, onSelect, page, onPage }: Props) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Run history</h2>
      {error ? (
        <Note tone="bad">Older runs could not be loaded.</Note>
      ) : !data ? (
        <Skeleton className="h-48" />
      ) : data.runs.length === 0 ? (
        <p className="text-muted">No audits yet.</p>
      ) : (
        <ol className="divide-y divide-line border-y border-line">
          {data.runs.map((run) => (
            <li key={run.id}>
              <button
                type="button"
                aria-current={run.id === selectedId}
                onClick={() => onSelect(run.id)}
                className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-wash ${
                  run.id === selectedId ? 'bg-teal-wash' : ''
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block">
                    <DateTime value={run.createdAt} />
                  </span>
                  <span className="block text-sm text-muted">
                    {run.status === 'succeeded' ? (
                      run.trigger === 'manual' ? 'Started by you' : 'Scheduled'
                    ) : (
                      <RunState run={run} />
                    )}
                  </span>
                </span>
                {run.overallScore !== null && (
                  <span className="text-lg font-semibold tabular-nums">{run.overallScore}</span>
                )}
              </button>
            </li>
          ))}
        </ol>
      )}
      {data && <Pager page={page} pages={data.pages} onPage={onPage} />}
    </section>
  );
}
