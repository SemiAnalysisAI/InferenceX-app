'use client';

import { useLocale } from '@/lib/i18n/use-locale';

import type { ProfitEstimatorRow } from './profit-estimator';
import {
  buildProfitSegments,
  LOSS_FILL,
  LOSS_HATCH_BG_OPACITY,
  type ProfitSegmentKind,
  profitEstimatorChartStrings,
  SEGMENT_OPACITY,
} from './ProfitEstimatorChart';

/** Top to bottom, including the hatched shortfall below the zero line. */
const PARTS = ['profit', 'labCut', 'tco', 'loss'] as const;

// The single-chip summary uses copper for profit. The comparison plot
// reserves hue for hardware and encodes each part by opacity instead.
export const PART_INK = {
  tco: 'var(--ix-series-b)',
  labCut: 'var(--ix-series-b)',
  profit: 'var(--ix-series-a)',
  loss: LOSS_FILL,
} as const;
export const PART_OPACITY = { tco: 0.42, labCut: 0.87, profit: 1, loss: 1 } as const;

export function ProfitSwatch({
  part,
  chart = false,
}: {
  part: ProfitSegmentKind;
  chart?: boolean;
}) {
  const ink = chart ? 'var(--ix-series-b)' : PART_INK[part];
  const opacity = chart ? SEGMENT_OPACITY : PART_OPACITY;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" className="shrink-0" aria-hidden="true">
      <rect
        x=".5"
        y=".5"
        width="11"
        height="11"
        rx="1.5"
        fill={ink}
        fillOpacity={part === 'loss' ? LOSS_HATCH_BG_OPACITY : opacity[part]}
        stroke={chart && part !== 'profit' ? ink : 'none'}
      />
      {part === 'loss' && <path d="M0 6 6 0 M.5 11.5 11.5 .5 M6 12 12 6" stroke={ink} />}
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
          <ProfitSwatch part={part} chart />
          <span>{t[part]}</span>
        </div>
      ))}
    </div>
  );
}
