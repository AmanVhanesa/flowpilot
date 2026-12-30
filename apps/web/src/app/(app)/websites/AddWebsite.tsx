'use client';

import { Dialog } from '@/components/Dialog';
import { ScheduleField } from '@/components/ScheduleField';
import { Button, Note, TextField } from '@/components/ui';
import { useForm } from '@/components/useForm';
import type { Plan } from '@/lib/types';

export interface NewWebsite {
  url: string;
  name: string;
  intervalMinutes: number;
}

interface Props {
  plan: Plan;
  onAdd: (website: NewWebsite) => Promise<void>;
  onClose: () => void;
}

export function AddWebsite({ plan, onAdd, onClose }: Props) {
  const { busy, error, fields, submit } = useForm(({ url = '', name = '', intervalMinutes }) =>
    onAdd({ url, name, intervalMinutes: Number(intervalMinutes) }),
  );

  return (
    <Dialog title="Add a website" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Note tone="bad">{error}</Note>}
        <TextField
          label="Website address"
          name="url"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          placeholder="www.yourcompany.com"
          hint="A public website. We visit it once now to make sure it is live."
          error={fields.url}
        />
        <TextField label="Name (optional)" name="name" error={fields.name} />
        <ScheduleField plan={plan} value={1440} error={fields.intervalMinutes} />
        <div className="flex justify-end gap-3 pt-1">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            {busy ? 'Checking site' : 'Add website'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
