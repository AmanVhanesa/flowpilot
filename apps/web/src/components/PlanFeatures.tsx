import { intervalName, websitesAllowed } from '@/lib/format';
import type { Plan } from '@/lib/types';

export function PlanFeatures({ plan }: { plan: Plan }) {
  return (
    <>
      <h2 className="text-xl font-semibold">{plan.name}</h2>
      <p className="mt-1 mb-5">
        <span className="text-3xl font-semibold tracking-tight">${plan.priceUsd}</span>
        <span className="text-muted"> per month</span>
      </p>
      <ul className="space-y-2">
        <li>{websitesAllowed(plan.maxWebsites)}</li>
        <li>Fastest schedule: {intervalName(plan.minIntervalMinutes).toLowerCase()}</li>
        <li>{plan.aiSuggestions ? 'Full report and AI suggestions' : 'Full report, no AI suggestions'}</li>
        {plan.id === 'business' && <li>Priority in the audit queue</li>}
      </ul>
    </>
  );
}
