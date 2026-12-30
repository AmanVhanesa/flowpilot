'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button, Note, PageTitle, TextField } from '@/components/ui';
import { useForm } from '@/components/useForm';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const { busy, error, fields, submit } = useForm(async (data) => {
    await api('POST', '/auth/forgot-password', data);
    setSent(true);
  });

  return (
    <>
      <PageTitle>Reset your password</PageTitle>
      {sent ? (
        <Note>If that account exists, a reset link is on its way. It works once, for 30 minutes.</Note>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          {error && <Note tone="bad">{error}</Note>}
          <TextField label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
          <Button type="submit" busy={busy} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-5">
        <Link href="/login" className="text-teal underline">
          Back to log in
        </Link>
      </p>
    </>
  );
}
