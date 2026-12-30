'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { Button, Note, TextField } from './ui';
import { useForm } from './useForm';

export function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next: string }) {
  const router = useRouter();
  const { busy, error, fields, submit } = useForm(async (data) => {
    await api('POST', `/auth/${mode}`, data);
    router.push(next);
    router.refresh();
  });
  const isSignup = mode === 'signup';

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {error && <Note tone="bad">{error}</Note>}
      {isSignup && <TextField label="Name" name="name" autoComplete="name" error={fields.name} />}
      <TextField label="Email" name="email" type="email" autoComplete="email" error={fields.email} />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete={isSignup ? 'new-password' : 'current-password'}
        hint={isSignup ? 'At least 10 characters' : undefined}
        error={fields.password}
      />
      <Button type="submit" busy={busy} className="w-full">
        {isSignup ? 'Create account' : 'Log in'}
      </Button>
      <p className="text-muted">
        {isSignup ? 'Already have an account? ' : 'New here? '}
        <Link href={isSignup ? '/login' : '/signup'} className="font-medium text-teal underline">
          {isSignup ? 'Log in' : 'Create an account'}
        </Link>
      </p>
      {!isSignup && (
        <p>
          <Link href="/forgot-password" className="text-teal underline">
            Forgot your password?
          </Link>
        </p>
      )}
    </form>
  );
}
