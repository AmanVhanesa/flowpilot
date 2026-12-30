'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import useSWR from 'swr';
import { DateTime } from '@/components/DateTime';
import { Dialog } from '@/components/Dialog';
import { PlanFeatures } from '@/components/PlanFeatures';
import { Button, Note, PageTitle } from '@/components/ui';
import { api, fetcher, messageOf } from '@/lib/api';
import type { Billing, Plan } from '@/lib/types';

interface Props {
  initial: { billing: Billing };
  checkout: string | null;
}

export function BillingView({ initial, checkout }: Props) {
  const router = useRouter();
  const { data = initial, mutate } = useSWR<{ billing: Billing }>('/billing', fetcher, {
    fallbackData: initial,
    // Stripe sends people back before its webhook has reached us.
    refreshInterval: (latest) => (checkout === 'success' && latest?.billing.plan.id === 'free' ? 1500 : 0),
  });
  const { billing } = data;
  const { plan } = billing;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function act(name: string, work: () => Promise<unknown>) {
    setBusy(name);
    setError(null);
    try {
      await work();
      await mutate();
      router.refresh(); // other pages show the plan too
      // With Stripe the change arrives through a webhook a moment later.
      if (billing.provider === 'stripe') for (const ms of [2000, 5000]) setTimeout(() => void mutate(), ms);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  }

  const choose = (target: Plan) =>
    act(target.id, async () => {
      const { url } = await api<{ url: string | null }>('POST', '/billing/plan', { plan: target.id });
      if (!url) return;
      window.location.assign(url);
      await new Promise(() => {}); // stay busy until the checkout opens
    });

  const cancel = (when: 'now' | 'period_end') =>
    act('cancel', async () => {
      await api('POST', '/billing/cancel', { when });
      setLeaving(false);
    });

  const waiting = checkout === 'success' && plan.id === 'free';

  return (
    <>
      <PageTitle>Billing and plan</PageTitle>
      <div className="mb-8 space-y-3">
        {error && <Note tone="bad">{error}</Note>}
        {waiting && <Note>Payment received. Waiting for the gateway to confirm, usually a few seconds.</Note>}
        {checkout === 'success' && !waiting && <Note>Thank you. You are now on the {plan.name} plan.</Note>}
        {checkout === 'cancelled' && <Note>Checkout cancelled. Nothing was charged.</Note>}
        {billing.status === 'past_due' && (
          <Note tone="bad">Your last payment failed. Your plan stays active while the payment is retried.</Note>
        )}
        {billing.cancelAtPeriodEnd && billing.currentPeriodEnd && (
          <Note tone="warn">
            Your {plan.name} plan ends on <DateTime value={billing.currentPeriodEnd} dateOnly />, then you move to Free.{' '}
            <button
              type="button"
              disabled={busy !== null}
              className="font-medium underline"
              onClick={() => act('resume', () => api('POST', '/billing/resume'))}
            >
              Keep {plan.name}
            </button>
          </Note>
        )}
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {billing.plans.map((option) => {
          const current = option.id === plan.id;
          return (
            <section
              key={option.id}
              className={`flex flex-col rounded-lg border p-6 ${current ? 'border-teal bg-teal-wash' : 'border-line'}`}
            >
              <PlanFeatures plan={option} />
              <div className="mt-auto pt-6">
                {current ? (
                  <p className="flex min-h-11 items-center font-semibold text-teal-dark">Your current plan</p>
                ) : option.id === 'free' ? (
                  <Button variant="secondary" className="w-full" disabled={busy !== null} onClick={() => setLeaving(true)}>
                    Move to Free
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    busy={busy === option.id}
                    disabled={busy !== null}
                    onClick={() => choose(option)}
                  >
                    {option.priceUsd > plan.priceUsd ? `Upgrade to ${option.name}` : `Switch to ${option.name}`}
                  </Button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {plan.id !== 'free' && billing.currentPeriodEnd && !billing.cancelAtPeriodEnd && (
        <p className="mt-6 text-muted">
          Next payment of ${plan.priceUsd} on <DateTime value={billing.currentPeriodEnd} dateOnly />.
        </p>
      )}

      {billing.provider === 'mock' ? (
        <TestTools billing={billing} busy={busy} act={act} />
      ) : (
        <p className="mt-10 rounded-lg bg-wash p-5">
          Payments run in Stripe test mode. Use card <strong>4242 4242 4242 4242</strong>, any future date and any CVC. Card{' '}
          <strong>4000 0000 0000 0341</strong> attaches but fails when charged.
        </p>
      )}

      {leaving && (
        <Dialog title="Move to Free?" onClose={() => setLeaving(false)}>
          {error && <Note tone="bad">{error}</Note>}
          <ul className="mb-6 list-disc space-y-1.5 pl-5">
            {billing.activeWebsites > 1 && (
              <li>
                Your oldest website stays active.{' '}
                {billing.activeWebsites === 2 ? 'The other one is' : `The other ${billing.activeWebsites - 1} are`} paused,
                not deleted.
              </li>
            )}
            <li>Audits run once a day at most, without AI suggestions.</li>
            <li>Existing reports stay available.</li>
          </ul>
          <div className="space-y-3">
            {!billing.cancelAtPeriodEnd && (
              <Button className="w-full" busy={busy === 'cancel'} onClick={() => cancel('period_end')}>
                At the end of the paid period
              </Button>
            )}
            <Button variant="secondary" className="w-full" disabled={busy !== null} onClick={() => cancel('now')}>
              Right now, without a refund
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

const EVENTS = [
  { event: 'payment_failed', label: 'Payment fails', when: 'active' },
  { event: 'payment_recovered', label: 'Payment recovers', when: 'past_due' },
  { event: 'period_end', label: 'Billing period ends', when: null },
] as const;

interface TestToolsProps {
  billing: Billing;
  busy: string | null;
  act: (name: string, work: () => Promise<unknown>) => Promise<void>;
}

/** Lets a reviewer trigger what a real gateway would do on its own. */
function TestTools({ billing, busy, act }: TestToolsProps) {
  return (
    <section className="mt-10 rounded-lg bg-wash p-5">
      <h2 className="font-semibold">Test mode</h2>
      <p className="mt-1 max-w-prose text-muted">
        This server uses the built-in mock gateway. No money moves.
        {billing.plan.id !== 'free' && ' These buttons send the signed webhook a real gateway would send.'}
      </p>
      {billing.plan.id !== 'free' && (
        <div className="mt-4 flex flex-wrap gap-3">
          {EVENTS.filter((e) => e.when === null || e.when === billing.status).map(({ event, label }) => (
            <Button
              key={event}
              variant="secondary"
              busy={busy === event}
              disabled={busy !== null}
              onClick={() => act(event, () => api('POST', '/billing/mock/simulate', { event }))}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
