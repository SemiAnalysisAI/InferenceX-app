'use client';

import { useState } from 'react';

import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { usePowerxRating } from '@/hooks/api/use-powerx-rating';
import { track } from '@/lib/analytics/analytics';
import type { buildHeadroomRows } from '@/lib/power/headroom';
import { compareGpuTypes, type PowerxRatingView, type RatingShare } from '@/lib/power/rating-share';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';

import { HW_REGISTRY } from '@semianalysisai/inferencex-constants';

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
    ratingTickPrefix: 'TDP, ',
    scope: 'Scope',
    selection: 'This selection',
    allModels: 'All current models',
    crossSubtitle: (points: number, gpus: number, models: number) =>
      `Measured average power per GPU as a share of TDP, ${points} points on ${gpus} GPU types across ${models} current models`,
    source: (models: string, excluded: string) =>
      `Source: SemiAnalysis InferenceX PowerX, latest published points on ${models}.${excluded ? ` ${excluded} is left out because its rating is not settled.` : ''}`,
    loading: 'Loading every current model…',
    failed: 'Could not load the cross-model view.',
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
    ratingTickPrefix: 'TDP，',
    scope: '范围',
    selection: '当前选择',
    allModels: '所有当前模型',
    crossSubtitle: (points: number, gpus: number, models: number) =>
      `每 GPU 实测平均功耗占 TDP 的比例，${models} 个当前模型、${gpus} 种 GPU 共 ${points} 个数据点`,
    source: (models: string, excluded: string) =>
      `来源：SemiAnalysis InferenceX PowerX，${models} 的最新已发布数据点。${excluded ? `${excluded} 的额定值尚未确定，未计入。` : ''}`,
    loading: '正在加载所有当前模型…',
    failed: '无法加载跨模型视图。',
    row: (label: string, min: string, median: string, max: string, p90: string, n: number) =>
      `${label}：${n} 个数据点，平均功耗为 TDP 的 ${min} 至 ${max}，中位数 ${median}；最高 P90 为 ${p90}。`,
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

/** Cross-model rows: each GPU type, its unofficial-run rows beneath it, a gap between vendors. */
export function crossModelRows(
  view: PowerxRatingView,
  runIndexByUrl: Readonly<Record<string, number>>,
): ChartRow[] {
  const rows: ChartRow[] = [];
  let vendor: string | undefined;
  const gpus = [
    ...new Set([...view.gpus, ...view.overlays.flatMap((o) => o.gpus)].map((g) => g.gpu)),
  ].toSorted(compareGpuTypes);
  for (const gpu of gpus) {
    const gapBefore = vendor !== undefined && vendor !== HW_REGISTRY[gpu].vendor;
    vendor = HW_REGISTRY[gpu].vendor;
    const entries = [
      ...view.gpus.filter((g) => g.gpu === gpu).map((g) => ({ g, runIndex: undefined })),
      ...view.overlays.flatMap((o) =>
        o.gpus.filter((g) => g.gpu === gpu).map((g) => ({ g, runIndex: runIndexByUrl[o.runUrl] })),
      ),
    ];
    entries.forEach(({ g, runIndex }, i) =>
      rows.push({
        key: `${gpu}-${runIndex ?? 'official'}`,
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
  return (
    <div className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
      {rows.map((row) => {
        const { minPercent, medianPercent, maxPercent, maxP90Percent, points: n } = row.rating;
        const dot = row.runIndex === undefined ? undefined : overlayRunColor(row.runIndex);
        return (
          <div
            key={row.key}
            className={`col-span-2 grid grid-cols-subgrid items-center ${row.gapBefore ? 'mt-3' : ''}`}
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
            <span className="text-right text-xs leading-tight break-words">{row.label}</span>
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
          <span
            key={tick}
            className={`absolute whitespace-nowrap ${tick === 100 && axisMax === 100 ? '-translate-x-1/2 sm:-translate-x-full' : '-translate-x-1/2'}`}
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
  const t = STRINGS[useLocale()];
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
  const excluded = view?.excludedGpus.map((gpu) => HW_REGISTRY[gpu]?.label ?? gpu).join(', ') ?? '';

  return (
    <section
      className="mt-4 min-w-0 space-y-3 px-1"
      data-testid="powerx-rating-range"
      data-scope={scope}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="flex items-center gap-1 text-sm font-medium">
            {t.title}
            <PowerBasisPill tag="gpu" />
          </h3>
          <p className="text-xs text-muted-foreground">
            {view
              ? t.crossSubtitle(view.points, view.gpus.length, view.models.length)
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
          />
        )}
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
      {chartRows.length > 0 && <RatingChart rows={chartRows} t={t} />}
      {view && (
        <p className="text-2xs text-muted-foreground" data-testid="powerx-rating-source">
          {t.source(view.models.map((entry) => entry.model).join(', '), excluded)}
        </p>
      )}
    </section>
  );
}
