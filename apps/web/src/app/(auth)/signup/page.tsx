import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthForm } from '@/components/AuthForm';
import { PageTitle } from '@/components/ui';
import { isLoggedIn } from '@/lib/server';

export const metadata: Metadata = { title: 'Create account' };

export default async function SignupPage() {
  if (await isLoggedIn()) redirect('/websites');
  return (
    <>
      <PageTitle>Create your account</PageTitle>
      <AuthForm mode="signup" next="/billing" />
    </>
  );
}
