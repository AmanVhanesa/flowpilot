import type { Metadata } from 'next';
import { load } from '@/lib/server';
import type { Billing, PlanId } from '@/lib/types';
import { CheckoutForm } from './CheckoutForm';

export const metadata: Metadata = { title: 'Test checkout' };

export default async function CheckoutPage({ params }: PageProps<'/checkout/[id]'>) {
  const { id } = await params;
  const [{ checkout }, { billing }] = await Promise.all([
    load<{ checkout: { id: string; plan: PlanId } }>(`/billing/mock/checkouts/${id}`),
    load<{ billing: Billing }>('/billing'),
  ]);
  const plan = billing.plans.find((p) => p.id === checkout.plan)!;
  return <CheckoutForm id={id} plan={plan} />;
}
