'use client';

import { useLocale } from '@/lib/i18n/use-locale';

import type { ProfitEstimatorRow } from './profit-estimator';
import {
  buildProfitSegments,
  profitEstimatorChartStrings,
  SEGMENT_OPACITY,
} from './ProfitEstimatorChart';

/** Top to bottom as the parts stack. A loss carries its own label, so it needs no entry. */
const PARTS = ['profit', 'labCut', 'tco'] as const;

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
          <svg width="24" height="12" viewBox="0 0 24 12" className="shrink-0" aria-hidden="true">
            <rect
              x="0.5"
              y="0.5"
              width="23"
              height="11"
              rx="1"
              fill="currentColor"
              fillOpacity={SEGMENT_OPACITY[part]}
              stroke="currentColor"
            />
          </svg>
          <span>{t[part]}</span>
        </div>
      ))}
    </div>
  );
}
