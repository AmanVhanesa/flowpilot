'use client';

import { useState } from 'react';
import { DateTime } from '@/components/DateTime';
import type { Run } from '@/lib/types';

const WIDTH = 304;
const HEIGHT = 120;
const PAD = { top: 10, right: 10, bottom: 10, left: 30 };

const y = (score: number) => PAD.top + (1 - score / 100) * (HEIGHT - PAD.top - PAD.bottom);

/** Overall score of the latest runs. The run history below it is the same data as a table. */
export function ScoreTrend({ runs }: { runs: Run[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = runs.filter((r) => r.overallScore !== null).reverse();
  if (points.length < 2) return null;

  const x = (i: number) => PAD.left + (i / (points.length - 1)) * (WIDTH - PAD.left - PAD.right);
  const line = points.map((r, i) => `${i ? 'L' : 'M'}${x(i)} ${y(r.overallScore!)}`).join('');
  const active = hovered ?? points.length - 1;
  const current = points[active]!;

  function follow(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const position = ((event.clientX - box.left) / box.width) * WIDTH;
    const step = (WIDTH - PAD.left - PAD.right) / (points.length - 1);
    setHovered(Math.min(points.length - 1, Math.max(0, Math.round((position - PAD.left) / step))));
  }

  return (
    <section>
      <h2 className="text-lg font-semibold">Score over time</h2>
      <p className="mb-2 text-sm text-muted">
        <span className="font-semibold text-ink tabular-nums">{current.overallScore}</span> on{' '}
        <DateTime value={current.createdAt} />
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={`Overall score of the last ${points.length} audits, from ${points[0]!.overallScore} to ${points.at(-1)!.overallScore}`}
        onPointerMove={follow}
        onPointerLeave={() => setHovered(null)}
      >
        {[0, 50, 100].map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-line" />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[12px] tabular-nums">
              {tick}
            </text>
          </g>
        ))}
        {hovered !== null && (
          <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-muted" />
        )}
        <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-teal" />
        <circle cx={x(active)} cy={y(current.overallScore!)} r={5} strokeWidth={2} className="fill-teal stroke-white" />
      </svg>
    </section>
  );
}
