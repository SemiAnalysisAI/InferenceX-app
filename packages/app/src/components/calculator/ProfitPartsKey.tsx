'use client';

import { useLocale } from '@/lib/i18n/use-locale';

import type { ProfitEstimatorRow } from './profit-estimator';
import {
  buildProfitSegments,
  LOSS_FILL,
  LOSS_HATCH_BG_OPACITY,
  type ProfitSegmentKind,
  profitEstimatorChartStrings,
} from './ProfitEstimatorChart';

/** Top to bottom, including the hatched shortfall below the zero line. */
const PARTS = ['profit', 'labCut', 'tco', 'loss'] as const;

// Each chart bar takes its chip's own color. Deepen the two neutral shades
// here and in the key so they stay distinct even with fine cuts in the ruler.
export const PART_INK = {
  tco: 'var(--ix-series-b)',
  labCut: 'var(--ix-series-b)',
  profit: 'var(--ix-series-a)',
  loss: LOSS_FILL,
} as const;
export const PART_OPACITY = { tco: 0.42, labCut: 0.87, profit: 1, loss: 1 } as const;

export function ProfitSwatch({ part }: { part: ProfitSegmentKind }) {
  return (
    <svg width="15" height="12" viewBox="0 0 15 12" className="shrink-0" aria-hidden="true">
      <rect
        x=".5"
        y=".5"
        width="14"
        height="11"
        rx="1"
        fill={PART_INK[part]}
        fillOpacity={part === 'loss' ? LOSS_HATCH_BG_OPACITY : PART_OPACITY[part]}
        stroke={PART_INK[part]}
        strokeOpacity=".8"
      />
      {part === 'loss' ? (
        <path d="M0 6 6 0 M0 12 12 0 M6 12 15 3 M12 12 15 9" stroke={PART_INK.loss} />
      ) : (
        <path d="M5 0v12M10 0v12" stroke="var(--background)" />
      )}
    </svg>
  );
}

/** What the shades of a bar mean, under the legend's entries. */
export function ProfitPartsKey({ rows }: { rows: readonly ProfitEstimatorRow[] }) {
  const t = profitEstimatorChartStrings(useLocale());
  const drawn = new Set(buildProfitSegments(rows).map((segment) => segment.kind));
  return (
    <div
      className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground"
      data-testid="profit-parts-key"
    >
      {PARTS.filter((part) => drawn.has(part)).map((part) => (
        <div key={part} className="flex items-center gap-2" data-part={part}>
          <ProfitSwatch part={part} />
          <span>{t[part]}</span>
        </div>
      ))}
    </div>
  );
}
