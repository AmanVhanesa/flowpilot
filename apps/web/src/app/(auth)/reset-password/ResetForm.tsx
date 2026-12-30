'use client';

import { useRouter } from 'next/navigation';
import { Button, Note, TextField } from '@/components/ui';
import { useForm } from '@/components/useForm';
import { api } from '@/lib/api';

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const { busy, error, fields, submit } = useForm(async ({ password }) => {
    await api('POST', '/auth/reset-password', { token, password });
    router.push('/login?reset=done');
  });

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {error && <Note tone="bad">{error}</Note>}
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters. You will be logged out everywhere."
        error={fields.password}
      />
      <Button type="submit" busy={busy} className="w-full">
        Change password
      </Button>
    </form>
  );
}
