import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { PlanFeatures } from '@/components/PlanFeatures';
import { ScoreCard } from '@/components/ScoreCard';
import { buttonClass } from '@/components/ui';
import type { Plan } from '@/lib/types';

const PLANS: Plan[] = [
  { id: 'free', name: 'Free', priceUsd: 0, maxWebsites: 1, minIntervalMinutes: 1440, aiSuggestions: false },
  { id: 'pro', name: 'Pro', priceUsd: 19, maxWebsites: 10, minIntervalMinutes: 60, aiSuggestions: true },
  { id: 'business', name: 'Business', priceUsd: 79, maxWebsites: null, minIntervalMinutes: 15, aiSuggestions: true },
];

// From a FlowPilot audit of nodejs.org on 30 December 2026.
const SAMPLE = {
  score: 97,
  categories: { seo: 99, performance: 92, accessibility: 97, content: 100, security: 100 },
  issues: [
    ['Heavy HTML', 'The largest page is 835 KB of HTML before images and scripts.'],
    ['Form fields without labels', '6 fields without a label a screen reader can announce.'],
  ],
};

export default function HomePage() {
  return (
    <>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <nav aria-label="Main" className="flex items-center gap-5">
          <Link href="/login" className="font-medium hover:underline">
            Log in
          </Link>
          <Link href="/signup" className={buttonClass()}>
            Sign up
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:py-20">
          <div>
            <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
              Know what to fix on your website before your visitors do
            </h1>
            <p className="mt-5 max-w-prose text-lg text-muted">
              FlowPilot audits your site on a schedule, scores its SEO, speed, accessibility and content, and tells you
              what to update first.
            </p>
            <Link href="/signup" className={`${buttonClass()} mt-8`}>
              Audit your website for free
            </Link>
          </div>
          <figure>
            <ScoreCard score={SAMPLE.score} categories={SAMPLE.categories} />
            <ul className="divide-y divide-line border-b border-line">
              {SAMPLE.issues.map(([title, detail]) => (
                <li key={title} className="py-4">
                  <p className="font-semibold">{title}</p>
                  <p className="text-muted">{detail}</p>
                </li>
              ))}
            </ul>
            <figcaption className="mt-3 text-sm text-muted">Our audit of nodejs.org, 30 December 2026</figcaption>
          </figure>
        </section>

        <section className="bg-wash">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 className="mb-8 text-3xl font-semibold tracking-tight">Plans</h2>
            <div className="grid gap-5 md:grid-cols-3">
              {PLANS.map((plan) => (
                <div key={plan.id} className="rounded-lg border border-line bg-white p-6">
                  <PlanFeatures plan={plan} />
                </div>
              ))}
            </div>
            <p className="mt-6 text-muted">This is a demo. Payments run in test mode and no money is charged.</p>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-4 px-4 py-8 text-muted sm:px-6">
        <p>FlowPilot</p>
        <Link href="/bot" className="underline">
          About our crawler
        </Link>
      </footer>
    </>
  );
}
