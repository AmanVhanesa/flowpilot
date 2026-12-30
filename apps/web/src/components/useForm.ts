'use client';

import { type FormEvent, useState } from 'react';
import { ApiError, messageOf } from '@/lib/api';

/** Pending and error state shared by every form. Field errors come from the server. */
export function useForm(onSubmit: (data: Record<string, string>) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSubmit(data);
    } catch (err) {
      const byField = err instanceof ApiError ? err.fields : {};
      setFields(byField);
      if (Object.keys(byField).length === 0) setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, fields, submit };
}
