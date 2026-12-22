'use client';

import { useState } from 'react';

import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { usePowerxRating } from '@/hooks/api/use-powerx-rating';
import { track } from '@/lib/analytics/analytics';
import type { buildHeadroomRows } from '@/lib/power/headroom';
import { compareGpuTypes, type PowerxRatingView, type RatingShare } from '@/lib/power/rating-share';
import { overlayRunColor, overlayRunIndex } from '@/lib/charts/overlay-run-style';
import { getScenarioLabel, type Scenario } from '@/lib/catalog/data-mappings';
import { useLocale } from '@/lib/i18n/use-locale';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

import { PowerBasisPill } from './PowerBasisPill';

const STRINGS = {
  en: {
    title: 'Draw vs Rating',
    subtitle: (points: number, chips: number) =>
      `Measured average power per GPU as a share of the TDP rating, ${points} points on ${chips} GPU lines`,
    crossSubtitle: (points: number, gpus: number, scenario: string) =>
      `Measured average power per GPU as a share of the TDP rating, ${points} ${scenario} points on ${gpus} GPU types`,
    median: 'Median point',
    range: 'Lowest to highest point',
    p90: 'Highest P90 power',
    rating: 'Rating',
    ratingTickPrefix: 'Rating, ',
    scope: 'Scope',
    selection: 'This selection',
    allModels: 'All current models',
    source: (models: number, scenario: string) =>
      `Source: SemiAnalysis InferenceX PowerX, latest published ${scenario} points on the ${models} current models.`,
    excluded: (gpus: string) => `${gpus} is left out because its rating is not settled.`,
    loading: 'Loading every current model…',
    failed: 'Could not load the cross-model view.',
    row: (label: string, min: string, median: string, max: string, p90: string, n: number) =>
      `${label}: ${n} points, average draw ${min} to ${max} of the rating, median ${median}; highest P90 ${p90}.`,
  },
  zh: {
    title: '功耗 vs 额定值',
    subtitle: (points: number, chips: number) =>
      `每 GPU 实测平均功耗占 TDP 额定值的比例，${chips} 条 GPU 曲线共 ${points} 个数据点`,
    crossSubtitle: (points: number, gpus: number, scenario: string) =>
      `每 GPU 实测平均功耗占 TDP 额定值的比例，${gpus} 种 GPU 共 ${points} 个${scenario}数据点`,
    median: '中位数据点',
    range: '最低到最高数据点',
    p90: '最高 P90 功耗',
    rating: '额定值',
    ratingTickPrefix: '额定值，',
    scope: '范围',
    selection: '当前选择',
    allModels: '所有当前模型',
    source: (models: number, scenario: string) =>
      `来源：SemiAnalysis InferenceX PowerX，${models} 个当前模型最新已发布的${scenario}数据点。`,
    excluded: (gpus: string) => `${gpus} 的额定值尚未确定，未计入。`,
    loading: '正在加载所有当前模型…',
    failed: '无法加载跨模型视图。',
    row: (label: string, min: string, median: string, max: string, p90: string, n: number) =>
      `${label}：${n} 个数据点，平均功耗为额定值的 ${min} 至 ${max}，中位数 ${median}；最高 P90 为 ${p90}。`,
  },
} as const;

type HeadroomRow = ReturnType<typeof buildHeadroomRows>[number];

const pct = (value: number) => `${Math.round(value)}%`;

interface ChartRow {
  key: string;
  label: string;
  rating: RatingShare;
  runIndex?: number;
  /** Leave a gap above this row (the first row of the next vendor). */
  gapBefore?: boolean;
}

/** Axis end: 100% (the rating) unless a P90 draw runs past it. */
export function ratingAxisMax(rows: readonly { rating: RatingShare }[]): number {
  const top = Math.max(100, ...rows.map((row) => row.rating.maxP90Percent));
  return Math.ceil(top / 20) * 20;
}

/** A scenario name inside a sentence: `Agentic` → `agentic`; `8K / 1K` keeps its casing. */
export const inlineScenarioLabel = (label: string) =>
  /^[A-Z][a-z]/u.test(label) ? label[0].toLowerCase() + label.slice(1) : label;

/**
 * Which values carry a printed label. A few rows label every median; more rows label
 * only the extremes the eye looks for: the lowest and highest median, and the lowest
 * highest-P90 with its median. Every value stays in the row's accessible label and tooltip.
 */
export function ratingLabels(rows: readonly { rating: RatingShare }[]): {
  medians: Set<number>;
  p90s: Set<number>;
} {
  if (rows.length <= 4) return { medians: new Set(rows.map((_, i) => i)), p90s: new Set() };
  const argBy = (value: (r: RatingShare) => number, pick: (a: number, b: number) => boolean) =>
    rows.reduce(
      (best, row, i) => (pick(value(row.rating), value(rows[best].rating)) ? i : best),
      0,
    );
  const lowMedian = argBy(
    (r) => r.medianPercent,
    (a, b) => a < b,
  );
  const highMedian = argBy(
    (r) => r.medianPercent,
    (a, b) => a > b,
  );
  const lowP90 = argBy(
    (r) => r.maxP90Percent,
    (a, b) => a < b,
  );
  return { medians: new Set([lowMedian, highMedian, lowP90]), p90s: new Set([lowP90]) };
}

/** Cross-model rows: each GPU type, its unofficial-run rows beneath it, a gap between vendors. */
export function crossModelRows(
  view: PowerxRatingView,
  runIndexByUrl: Record<string, number>,
): ChartRow[] {
  const rows: ChartRow[] = [];
  let vendor: string | undefined;
  const gpus = [
    ...new Set([...view.gpus, ...view.overlays.flatMap((o) => o.gpus)].map((g) => g.gpu)),
  ].toSorted(compareGpuTypes);
  for (const gpu of gpus) {
    const gapBefore = vendor !== undefined && vendor !== HW_REGISTRY[gpu].vendor;
    vendor = HW_REGISTRY[gpu].vendor;
    // Overlay keys carry the run URL, so a run missing from the index map never
    // collides with the official row or another run.
    const entries = [
      ...view.gpus
        .filter((g) => g.gpu === gpu)
        .map((g) => ({ g, key: `${gpu}-official`, runIndex: undefined as number | undefined })),
      ...view.overlays.flatMap((o) =>
        o.gpus
          .filter((g) => g.gpu === gpu)
          .map((g) => ({
            g,
            key: `${gpu}-${o.runUrl}`,
            runIndex: overlayRunIndex(o.runUrl, runIndexByUrl),
          })),
      ),
    ];
    entries.forEach(({ g, key, runIndex }, i) =>
      rows.push({
        key,
        label: g.label,
        rating: g.rating,
        runIndex,
        gapBefore: gapBefore && i === 0,
      }),
    );
  }
  return rows;
}

function RatingChart({
  rows,
  t,
}: {
  rows: readonly ChartRow[];
  t: (typeof STRINGS)[keyof typeof STRINGS];
}) {
  const axisMax = ratingAxisMax(rows);
  // The right gutter keeps the last tick label and a P90 diamond at the edge inside the card.
  const at = (value: number) => `calc((100% - 1.5rem) * ${Math.max(0, value) / axisMax})`;
  const ticks = Array.from({ length: axisMax / 20 + 1 }, (_, i) => i * 20);
  const labels = ratingLabels(rows);
  const grid = (
    <>
      {ticks.map((tick) => (
        <span
          key={tick}
          className={`absolute inset-y-0 ${tick === 100 ? 'w-0.5 -translate-x-1/2 bg-foreground/70' : 'w-px bg-border/60'}`}
          style={{ left: at(tick) }}
        />
      ))}
    </>
  );
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 sm:gap-x-4">
      {rows.map((row, index) => {
        const { minPercent, medianPercent, maxPercent, maxP90Percent, points: n } = row.rating;
        const dot = row.runIndex === undefined ? undefined : overlayRunColor(row.runIndex);
        return (
          <div key={row.key} className="col-span-2 grid grid-cols-subgrid">
            {row.gapBefore && (
              <>
                <span />
                <div className="relative h-4" aria-hidden>
                  {grid}
                </div>
              </>
            )}
            <div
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
              <span className="max-w-28 text-right text-xs leading-tight break-words text-foreground/90 sm:max-w-56 sm:text-sm">
                {row.label}
              </span>
              <div className="relative h-8 sm:h-9">
                {grid}
                <span
                  className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#c9d3e8] sm:h-2 dark:bg-[#2e3f63]"
                  style={{ left: at(minPercent), width: at(maxPercent - minPercent) }}
                  title={`${t.range} ${pct(minPercent)}–${pct(maxPercent)}`}
                />
                <span
                  className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-blue-500 ring-2 ring-background"
                  style={{ left: at(medianPercent), ...(dot ? { backgroundColor: dot } : {}) }}
                  title={`${t.median} ${pct(medianPercent)}`}
                />
                {labels.medians.has(index) && (
                  <span
                    className="absolute bottom-1/2 mb-2 -translate-x-1/2 text-2xs font-medium text-foreground/80 tabular-nums sm:text-xs"
                    style={{ left: at(medianPercent) }}
                  >
                    {pct(medianPercent)}
                  </span>
                )}
                <span
                  className="absolute top-1/2 size-2 -translate-1/2 rotate-45 bg-orange-600 sm:size-2.5"
                  style={{ left: at(maxP90Percent) }}
                  title={`${t.p90} ${pct(maxP90Percent)}`}
                />
                {labels.p90s.has(index) && (
                  <span
                    className="absolute bottom-1/2 mb-2 -translate-x-1/2 text-2xs font-medium text-foreground/80 tabular-nums sm:text-xs"
                    style={{ left: at(maxP90Percent) }}
                  >
                    {pct(maxP90Percent)}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <span />
      <div
        className="relative mt-1.5 h-4 text-2xs text-muted-foreground tabular-nums sm:text-xs"
        aria-hidden
      >
        {ticks.map((tick) => (
          <span
            key={tick}
            className={`absolute whitespace-nowrap ${tick === 100 && axisMax === 100 ? '-translate-x-1/2 sm:-translate-x-[70%]' : '-translate-x-1/2'}`}
            style={{ left: at(tick) }}
          >
            {tick === 100 && <span className="hidden sm:inline">{t.ratingTickPrefix}</span>}
            {pct(tick)}
          </span>
        ))}
      </div>
    </div>
  );
}

type Scope = 'selection' | 'all';

/**
 * Per GPU line on the Power draw view shown as % of TDP: the spread of measured
 * average draw over every point (lowest to highest, median dot) and the highest
 * P90 draw (diamond), against the rating at 100%. Reads the headroom rows; the
 * All current models scope pools every current model per GPU type instead.
 */
export function PowerXRatingRange({
  rows,
  sequence,
}: {
  rows: readonly HeadroomRow[];
  /** Scenario the cross-model scope pools; omit to hide the scope toggle. */
  sequence?: string;
}) {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [scope, setScope] = useState<Scope>('selection');
  const { unofficialRunInfos, runIndexByUrl } = useUnofficialRun();
  const cross = usePowerxRating(
    sequence ?? '',
    unofficialRunInfos.map((info) => String(info.id)),
    scope === 'all' && sequence !== undefined,
  );
  // Without selection rows the toggle still offers the cross-model scope.
  if (rows.length === 0 && sequence === undefined) return null;
  const points = rows.reduce((sum, row) => sum + row.rating.points, 0);
  const view = scope === 'all' ? cross.data : undefined;
  const chartRows: ChartRow[] = view
    ? crossModelRows(view, runIndexByUrl)
    : scope === 'selection'
      ? [...rows]
      : [];
  const scenario = sequence
    ? inlineScenarioLabel(getScenarioLabel(sequence as Scenario, locale))
    : '';
  const excluded = view?.excludedGpus.map((gpu) => gpu.toUpperCase()).join(', ') ?? '';

  return (
    <section
      className="mt-4 min-w-0 space-y-4 px-1"
      data-testid="powerx-rating-range"
      data-scope={scope}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-[1_1_18rem] space-y-1">
          <h3 className="flex items-center gap-1.5 text-base font-semibold">
            {t.title}
            <PowerBasisPill tag="gpu" />
          </h3>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {view
              ? t.crossSubtitle(view.points, view.gpus.length, scenario)
              : scope === 'selection'
                ? t.subtitle(points, rows.length)
                : cross.isError
                  ? t.failed
                  : t.loading}
          </p>
        </div>
        {sequence !== undefined && (
          <SegmentedToggle
            value={scope}
            options={[
              { value: 'selection', label: t.selection },
              { value: 'all', label: t.allModels },
            ]}
            onValueChange={(next) => {
              setScope(next);
              track('inference_powerx_rating_scope_changed', { scope: next });
            }}
            ariaLabel={t.scope}
            testId="powerx-rating-scope"
            className="shrink-0"
          />
        )}
      </div>
      <ul
        className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-muted-foreground sm:text-sm"
        aria-hidden
      >
        <li className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-blue-500" />
          {t.median}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-2 w-5 rounded-full bg-[#c9d3e8] dark:bg-[#2e3f63]" />
          {t.range}
        </li>
        <li className="flex items-center gap-2">
          <span className="size-2 rotate-45 bg-orange-600" />
          {t.p90}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3.5 w-0.5 bg-foreground/70" />
          {t.rating}
        </li>
      </ul>
      {chartRows.length > 0 && <RatingChart rows={chartRows} t={t} />}
      {view && (
        <p
          className="text-2xs leading-relaxed text-muted-foreground sm:text-xs"
          data-testid="powerx-rating-source"
          title={view.models.map((entry) => `${entry.model}: ${entry.points}`).join('\n')}
        >
          {t.source(view.models.length, scenario)}
          {excluded && (
            <>
              <br />
              {t.excluded(excluded)}
            </>
          )}
        </p>
      )}
    </section>
  );
}
