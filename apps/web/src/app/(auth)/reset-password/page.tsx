import type { Metadata } from 'next';
import Link from 'next/link';
import { Note, PageTitle } from '@/components/ui';
import { ResetForm } from './ResetForm';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage({ searchParams }: PageProps<'/reset-password'>) {
  const { token } = await searchParams;
  return (
    <>
      <PageTitle>Choose a new password</PageTitle>
      {typeof token === 'string' ? (
        <ResetForm token={token} />
      ) : (
        <Note tone="bad">
          This link is incomplete.{' '}
          <Link href="/forgot-password" className="underline">
            Request a new one
          </Link>
          .
        </Note>
      )}
    </>
  );
}
