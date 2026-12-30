'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Note, PageTitle, TextField } from '@/components/ui';
import { useForm } from '@/components/useForm';
import { api } from '@/lib/api';
import type { Plan } from '@/lib/types';

const CARDS = [
  { number: '4242 4242 4242 4242', result: 'Payment succeeds' },
  { number: '4000 0000 0000 0002', result: 'Card is declined' },
];

export function CheckoutForm({ id, plan }: { id: string; plan: Plan }) {
  const router = useRouter();
  const [cardNumber, setCardNumber] = useState(CARDS[0]!.number);
  const { busy, error, submit } = useForm(async () => {
    await api('POST', `/billing/mock/checkouts/${id}/pay`, { cardNumber });
    router.push('/billing?checkout=success');
    router.refresh();
  });

  return (
    <div className="mx-auto max-w-md">
      <PageTitle>Subscribe to {plan.name}</PageTitle>
      <p className="mb-6 flex justify-between border-y border-line py-4 text-lg">
        <span>Due today, then monthly</span>
        <span className="font-semibold">${plan.priceUsd}.00</span>
      </p>
      <form onSubmit={submit} className="space-y-5" noValidate>
        {error && <Note tone="bad">{error}</Note>}
        <TextField
          label="Test card number"
          name="cardNumber"
          inputMode="numeric"
          autoComplete="off"
          value={cardNumber}
          onChange={(e) => setCardNumber(e.target.value)}
          hint="This is a test checkout. Do not enter a real card."
        />
        <fieldset>
          <legend className="mb-2 font-medium">Fill in a test card</legend>
          <div className="space-y-2">
            {CARDS.map((card) => (
              <button
                key={card.number}
                type="button"
                onClick={() => setCardNumber(card.number)}
                className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-3 rounded-md border border-line px-3 py-1.5 hover:bg-wash"
              >
                <span className="tabular-nums">{card.number}</span>
                <span className="text-muted">{card.result}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <Button type="submit" busy={busy} className="w-full">
          Pay ${plan.priceUsd}.00
        </Button>
        <Link href="/billing?checkout=cancelled" className="block text-center text-teal underline">
          Cancel and go back
        </Link>
      </form>
    </div>
  );
}
