import type { Run } from '@/lib/types';
import { Spinner } from './ui';

const LABEL: Record<Run['status'], string> = {
  queued: 'Waiting in queue',
  running: 'Auditing',
  retrying: 'Will retry',
  analysing: 'Writing suggestions',
  succeeded: 'Done',
  failed: 'Failed',
};

export function RunState({ run }: { run: Run }) {
  const busy = run.status === 'running' || run.status === 'analysing' || run.status === 'queued';
  const tone = run.status === 'failed' ? 'text-bad' : run.status === 'retrying' ? 'text-warn' : 'text-muted';
  return (
    <span className={`inline-flex items-center gap-2 ${tone}`}>
      {busy && <Spinner />}
      {LABEL[run.status]}
    </span>
  );
}
