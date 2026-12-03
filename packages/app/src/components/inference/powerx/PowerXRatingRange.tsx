'use client';

import type { buildHeadroomRows } from '@/lib/power/headroom';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';

import { PowerBasisPill } from './PowerBasisPill';

const STRINGS = {
  en: {
    title: 'Draw vs Rating',
    subtitle: (points: number, chips: number) =>
      `Measured average power per GPU as a share of TDP, ${points} points on ${chips} GPU lines`,
    median: 'Median point',
    range: 'Lowest to highest point',
    p90: 'Highest P90 power',
    rating: 'TDP',
    row: (label: string, min: string, median: string, max: string, p90: string, n: number) =>
      `${label}: ${n} points, average draw ${min} to ${max} of TDP, median ${median}; highest P90 ${p90}.`,
  },
  zh: {
    title: '功耗 vs 额定值',
    subtitle: (points: number, chips: number) =>
      `每 GPU 实测平均功耗占 TDP 的比例，${chips} 条 GPU 曲线共 ${points} 个数据点`,
    median: '中位数据点',
    range: '最低到最高数据点',
    p90: '最高 P90 功耗',
    rating: 'TDP',
    row: (label: string, min: string, median: string, max: string, p90: string, n: number) =>
      `${label}：${n} 个数据点，平均功耗为 TDP 的 ${min} 至 ${max}，中位数 ${median}；最高 P90 为 ${p90}。`,
  },
} as const;

type HeadroomRow = ReturnType<typeof buildHeadroomRows>[number];

const pct = (value: number) => `${Math.round(value)}%`;

/** Axis end: 100% (the rating) unless a P90 draw runs past it. */
export function ratingAxisMax(rows: readonly HeadroomRow[]): number {
  const top = Math.max(100, ...rows.map((row) => row.rating.maxP90Percent));
  return Math.ceil(top / 20) * 20;
}

/**
 * Per GPU line on the Power draw view shown as % of TDP: the spread of measured
 * average draw over every point (lowest to highest, median dot) and the highest
 * P90 draw (diamond), against the rating at 100%. Reads the headroom rows.
 */
export function PowerXRatingRange({ rows }: { rows: readonly HeadroomRow[] }) {
  const t = STRINGS[useLocale()];
  if (rows.length === 0) return null;
  const axisMax = ratingAxisMax(rows);
  // The right gutter keeps the last tick label and a P90 diamond at the edge inside the card.
  const at = (value: number) => `calc((100% - 1.5rem) * ${Math.max(0, value) / axisMax})`;
  const ticks = Array.from({ length: axisMax / 20 + 1 }, (_, i) => i * 20);
  const points = rows.reduce((sum, row) => sum + row.rating.points, 0);

  return (
    <section className="mt-4 min-w-0 space-y-3 px-1" data-testid="powerx-rating-range">
      <div className="space-y-1">
        <h3 className="flex items-center gap-1 text-sm font-medium">
          {t.title}
          <PowerBasisPill tag="gpu" />
        </h3>
        <p className="text-xs text-muted-foreground">{t.subtitle(points, rows.length)}</p>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-sky-500" />
          {t.median}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-1.5 w-4 rounded-full bg-sky-500/30" />
          {t.range}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rotate-45 bg-orange-500" />
          {t.p90}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-px bg-foreground/70" />
          {t.rating}
        </li>
      </ul>
      <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
        {rows.map((row) => {
          const { minPercent, medianPercent, maxPercent, maxP90Percent, points: n } = row.rating;
          const dot = row.runIndex === undefined ? undefined : overlayRunColor(row.runIndex);
          return (
            <div
              key={row.key}
              className="col-span-2 grid grid-cols-subgrid items-center"
              data-testid="powerx-rating-row"
              data-run-index={row.runIndex}
              role="img"
              aria-label={t.row(
                row.label,
                pct(minPercent),
                pct(medianPercent),
                pct(maxPercent),
                pct(maxP90Percent),
                n,
              )}
            >
              <span className="truncate text-right text-xs" title={row.label}>
                {row.label}
              </span>
              <div className="relative h-9">
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    className={`absolute inset-y-0 ${tick === 100 ? 'w-0.5 bg-foreground/60' : 'w-px bg-border/50'}`}
                    style={{ left: at(tick) }}
                  />
                ))}
                <span
                  className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-sky-500/30"
                  style={{ left: at(minPercent), width: at(maxPercent - minPercent) }}
                />
                <span
                  className="absolute top-1/2 size-3 -translate-1/2 rounded-full border-2 border-background bg-sky-500"
                  style={{ left: at(medianPercent), ...(dot ? { backgroundColor: dot } : {}) }}
                />
                <span
                  className="absolute top-0 -translate-x-1/2 text-2xs text-muted-foreground tabular-nums"
                  style={{ left: at(medianPercent) }}
                >
                  {pct(medianPercent)}
                </span>
                <span
                  className="absolute top-1/2 size-2.5 -translate-1/2 rotate-45 bg-orange-500"
                  style={{ left: at(maxP90Percent) }}
                  title={`${t.p90} ${pct(maxP90Percent)}`}
                />
              </div>
            </div>
          );
        })}
        <span />
        <div className="relative h-4 text-2xs text-muted-foreground tabular-nums" aria-hidden>
          {ticks.map((tick) => (
            <span key={tick} className="absolute -translate-x-1/2" style={{ left: at(tick) }}>
              {pct(tick)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
