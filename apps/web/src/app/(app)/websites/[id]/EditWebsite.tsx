'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Dialog } from '@/components/Dialog';
import { ScheduleField } from '@/components/ScheduleField';
import { Button, Note, TextField } from '@/components/ui';
import { useForm } from '@/components/useForm';
import { api, messageOf } from '@/lib/api';
import type { Plan, Website } from '@/lib/types';

interface Props {
  plan: Plan;
  website: Website;
  onClose: () => void;
  onSaved: () => void;
}

export function EditWebsite({ plan, website, onClose, onSaved }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { busy, error, fields, submit } = useForm(async ({ name, intervalMinutes }) => {
    await api('PATCH', `/websites/${website.id}`, { name, intervalMinutes: Number(intervalMinutes) });
    onSaved();
  });

  async function remove() {
    setDeleting(true);
    try {
      await api('DELETE', `/websites/${website.id}`);
      router.push('/websites');
    } catch (err) {
      setDeleteError(messageOf(err));
      setDeleting(false);
    }
  }

  if (confirming) {
    return (
      <Dialog title={`Delete ${website.name}?`} onClose={onClose}>
        <p className="mb-5">This also deletes every audit report of this website. It cannot be undone.</p>
        {deleteError && <Note tone="bad">{deleteError}</Note>}
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
          <Button variant="danger" busy={deleting} onClick={remove}>
            Delete website
          </Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Edit website" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Note tone="bad">{error}</Note>}
        <TextField label="Name" name="name" defaultValue={website.name} error={fields.name} />
        <TextField
          label="Website address"
          name="url"
          defaultValue={website.url}
          disabled
          hint="Past reports belong to this address. Add a new website to audit another one."
        />
        <ScheduleField plan={plan} value={website.intervalMinutes} error={fields.intervalMinutes} />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button type="button" className="min-h-11 font-medium text-bad underline" onClick={() => setConfirming(true)}>
            Delete website
          </button>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" busy={busy}>
              Save
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}
