'use client';

import { useMemo } from 'react';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import { gpuSecondsPerClip } from './comparison';
import { layoutLabel, unrecordedParallelism } from './deployment';
import { cost, figures } from './format';
import type { ResultCell } from './results';
import { RESULTS_X_METRICS, type CostBasis, type ResultsChartSeries } from './results-chart';
import type { ScalingLine, ScalingStep } from './scaling';
import { STRINGS as CHART_STRINGS, namedPrecision, pillText } from './VideoResultsChart';
import VideoRowList from './VideoRowList';

const STRINGS = {
  en: {
    ...CHART_STRINGS.en,
    chip: 'Chip',
    speedup: 'Speedup',
    versus: (gpus: string) => `vs ${gpus}`,
    ideal: (times: string) => `ideal ${times}×`,
    noSingleGpu: 'no 1-GPU result',
    efficiency: 'Efficiency',
    gpuSeconds: 'GPU-seconds per clip',
    replicasNote:
      'Each row is one request split across more GPUs. Running the same GPUs as independent replicas of the baseline is a different trade: cost and latency per clip stay at the baseline’s and only throughput grows.',
    unrecordedNote:
      '“× other 2” means a further factor of 2 splits the GPUs beyond tensor parallel (TP) × Ulysses, such as CFG parallel (one guidance pass per GPU). This table does not load it; the deployment’s Configuration tab names it. Such a step is not pure TP or Ulysses scaling.',
  },
  zh: {
    ...CHART_STRINGS.zh,
    chip: '芯片',
    speedup: '加速比',
    versus: (gpus: string) => `vs ${gpus}`,
    ideal: (times: string) => `理想 ${times}×`,
    noSingleGpu: '无单 GPU 结果',
    efficiency: '效率',
    gpuSeconds: '每条视频的 GPU 秒数',
    replicasNote:
      '每行都是把单个请求拆分到更多 GPU 上。用同样的 GPU 运行多个相互独立的基线副本是另一种取舍：每条视频的成本和延迟与基线相同，只提高吞吐量。',
    unrecordedNote:
      '“× 其他 2”表示在 tensor parallel (TP) × Ulysses 之外，还有一个 2 倍的并行因子在拆分 GPU，例如 CFG parallel（每张 GPU 各跑一次 guidance 推理）。本表不读取该因子，可在该部署的“配置”标签页查看；这样的一步并非纯粹的 TP 或 Ulysses 扩展。',
  },
};

/** A plotted line with every GPU count it measured, as strong scaling of one request. */
export interface ScalingSeries {
  series: ResultsChartSeries;
  line: ScalingLine<ResultCell>;
}

interface Row {
  series: ResultsChartSeries;
  baseline: ResultCell;
  cell: ResultCell;
  /** Null on the line's baseline row. */
  step: ScalingStep<ResultCell> | null;
}

/** "+15%"; a change that rounds away reads "0%". */
function signedPercent(ratio: number): string {
  const percent = Math.round((ratio - 1) * 100);
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`;
}

/**
 * What each added GPU buys on the lines the chart draws: every measured GPU count against
 * its line's fewest, with the speedup drawn inside the ideal linear one.
 */
export default function VideoScalingTable({
  lines,
  basis,
  phone,
  colorFor,
}: {
  lines: readonly ScalingSeries[];
  basis: CostBasis;
  /** A phone lists the rows, because seven columns do not fit its width. */
  phone: boolean;
  colorFor: (hardwareKey: string) => string;
}) {
  const locale = useLocale();
  const s = STRINGS[locale];
  const rows = useMemo<Row[]>(
    () =>
      lines.flatMap(({ series, line: { baseline, steps } }) => [
        { series, baseline, cell: baseline, step: null },
        ...steps.map((step) => ({ series, baseline, cell: step.cell, step })),
      ]),
    [lines],
  );
  const columns = useMemo<DataTableColumn<Row>[]>(() => {
    const precisions = [...new Set(lines.map(({ series }) => series.precision))];
    const chip = ({ series }: Row) =>
      pillText(series, s, false, namedPrecision(series.precision, precisions));
    const color = ({ series }: Row) =>
      series.overlay ? overlayRunColor(0) : colorFor(series.hardwareKey);
    // Every bar shares one scale, so a 2× step is a quarter the length of an 8× one.
    const widest = Math.max(1, ...rows.map(({ step }) => step?.ideal ?? 1));
    const share = (times: number) => `${(Math.min(times, widest) / widest) * 100}%`;
    // A split that does not multiply to the GPU count ends in "× other 2"; the note below says why.
    const layout = ({ cell: { point } }: Row) => layoutLabel(point, locale);
    const number = (
      header: string,
      value: (row: Row) => number | null,
      text: (value: number) => string = figures,
    ): DataTableColumn<Row> => ({
      header,
      align: 'right',
      cell: (row) => {
        const n = value(row);
        return n === null ? '—' : text(n);
      },
      sortValue: (row) => value(row) ?? '',
    });
    return [
      {
        header: s.chip,
        cell: (row) => (
          <>
            <span className="flex items-center gap-2 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: color(row) }}
              />
              {chip(row)}
            </span>
            {/* A phone's row is headed by this column, so it carries the GPU count there. */}
            <span className="block text-xs font-normal md:hidden">{layout(row)}</span>
          </>
        ),
        sortValue: chip,
        className: 'font-medium',
        pinned: true,
      },
      {
        header: s.deployment,
        cell: layout,
        sortValue: ({ cell }) => cell.point.participating ?? '',
        className: 'whitespace-nowrap max-md:hidden',
      },
      number(RESULTS_X_METRICS.p50.hoverLabel![locale], ({ cell }) => cell.point.p50),
      {
        header: s.speedup,
        cell: (row) => {
          const { step, baseline } = row;
          if (step === null)
            return (
              <span className="text-muted-foreground">
                {[s.baseline, baseline.point.participating === 1 ? null : s.noSingleGpu]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            );
          return (
            <div className="flex items-center gap-3 whitespace-nowrap">
              <span className="w-32 shrink-0">
                <span className="font-medium tabular-nums">{step.speedup?.toFixed(2) ?? '—'}×</span>{' '}
                <span className="text-muted-foreground">
                  {s.versus(s.gpus(baseline.point.participating))}
                </span>
              </span>
              <div className="relative mr-16 h-2 min-w-28 flex-1">
                <div
                  className="absolute inset-y-0 left-0 rounded-sm border border-muted-foreground/50"
                  style={{ width: share(step.ideal) }}
                />
                {step.speedup !== null && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-sm"
                    style={{ width: share(step.speedup), backgroundColor: color(row) }}
                  />
                )}
                <span
                  className="absolute top-1/2 -translate-y-1/2 pl-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                  style={{ left: share(step.ideal) }}
                >
                  {s.ideal(figures(step.ideal))}
                </span>
              </div>
            </div>
          );
        },
        sortValue: ({ step }) => step?.speedup ?? '',
      },
      number(
        s.efficiency,
        ({ step }) => step?.efficiency ?? null,
        (value) => `${Math.round(value * 100)}%`,
      ),
      number(s.gpuSeconds, ({ cell }) => gpuSecondsPerClip(cell.point)),
      {
        header: s.perClip,
        align: 'right',
        cell: ({ cell, step }) => (
          <span className="whitespace-nowrap">
            {cost(cell.cost[basis]?.perVideo) ?? '—'}
            {/* Held on the baseline row too, so the dollar figures stay in one column. */}
            <span className="inline-block w-12 text-right">
              {typeof step?.relativeCost === 'number' && signedPercent(step.relativeCost)}
            </span>
          </span>
        ),
        sortValue: ({ cell }) => cell.cost[basis]?.perVideo ?? '',
      },
    ];
  }, [lines, rows, basis, colorFor, locale, s]);

  return (
    <>
      {phone ? (
        <VideoRowList
          data={rows}
          columns={columns}
          wide={s.speedup}
          testId="video-results-scaling"
        />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          searchable={false}
          paginated={false}
          testId="video-results-scaling"
          analyticsPrefix="video_results_scaling"
        />
      )}
      <div
        className="mt-3 space-y-1 text-xs text-muted-foreground"
        data-testid="video-results-scaling-note"
      >
        <p>{s.replicasNote}</p>
        {rows.some(({ cell }) => (unrecordedParallelism(cell.point) ?? 1) !== 1) && (
          <p>{s.unrecordedNote}</p>
        )}
      </div>
    </>
  );
}
