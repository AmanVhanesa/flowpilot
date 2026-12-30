import type { Category } from '@/lib/types';

const NAMES: Record<Category, string> = {
  seo: 'SEO',
  performance: 'Speed',
  accessibility: 'Accessibility',
  content: 'Content',
  security: 'Security',
};

export function ScoreCard({ score, categories }: { score: number; categories: Record<Category, number> }) {
  return (
    <div className="grid items-center gap-6 rounded-lg bg-teal p-6 text-white sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-10 sm:p-8">
      <p className="flex items-baseline gap-2 sm:block">
        <span className="block text-7xl leading-none font-semibold tracking-tighter tabular-nums sm:text-8xl">{score}</span>
        <span className="text-white/85">out of 100</span>
      </p>
      <dl className="space-y-2.5">
        {(Object.keys(NAMES) as Category[]).map((name) => (
          <div key={name} className="grid grid-cols-[7rem_minmax(0,1fr)_2rem] items-center gap-3">
            <dt>{NAMES[name]}</dt>
            <dd className="order-last text-right font-semibold tabular-nums">{categories[name]}</dd>
            <div aria-hidden className="h-2 rounded-r-sm bg-white/20">
              <div className="h-full rounded-r-sm bg-white" style={{ width: `${categories[name]}%` }} />
            </div>
          </div>
        ))}
      </dl>
    </div>
  );
}
