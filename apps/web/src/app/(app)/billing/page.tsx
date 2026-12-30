import type { Metadata } from 'next';
import { load } from '@/lib/server';
import type { Billing } from '@/lib/types';
import { BillingView } from './BillingView';

export const metadata: Metadata = { title: 'Billing' };

export default async function BillingPage({ searchParams }: PageProps<'/billing'>) {
  const [{ checkout }, initial] = await Promise.all([searchParams, load<{ billing: Billing }>('/billing')]);
  return <BillingView initial={initial} checkout={typeof checkout === 'string' ? checkout : null} />;
}
