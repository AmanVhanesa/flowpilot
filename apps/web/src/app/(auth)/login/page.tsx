import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/AuthForm';
import { Note, PageTitle } from '@/components/ui';
import { isLoggedIn } from '@/lib/server';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next, reset } = await searchParams;
  // Only paths on this site: "//evil.example" and "/\evil.example" are absolute addresses to a browser.
  const target = typeof next === 'string' && /^\/[a-z]/i.test(next) ? next : '/websites';
  if (await isLoggedIn()) redirect(target);

  return (
    <>
      <PageTitle>Log in</PageTitle>
      {reset === 'done' && (
        <div className="mb-5">
          <Note>Your password has been changed. Log in with the new one.</Note>
        </div>
      )}
      <AuthForm mode="login" next={target} />
    </>
  );
}
