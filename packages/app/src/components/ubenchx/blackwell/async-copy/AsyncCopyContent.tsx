'use client';

import { useMemo } from 'react';

import { useChartChoice } from '@/hooks/useChartChoice';
import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { Trn3Select } from '../../trainium3/Trn3Select';
import { BytesInFlightView } from '../BytesInFlightView';
import { BLACKWELL_LOAD_METRICS } from '../load';
import {
  BLACKWELL_LOAD_STRINGS,
  blackwellLatencyLine,
  blackwellLoadMetricOptions,
  blackwellLoadReferenceLines,
  blackwellSpreadLine,
  blackwellThroughputLines,
} from '../load-strings';
import { blackwellCount } from '../units';
import { ASYNC_COPY_RESULT } from './result';
import {
  ASYNC_COPY_CONFIGS,
  ASYNC_COPY_GROUPINGS,
  asyncCopyChart,
  asyncCopyConfiguration,
  asyncCopyControls,
  asyncCopyCsvTable,
  asyncCopySeries,
  asyncCopyXAxis,
  type AsyncCopyConfiguration,
  type AsyncCopyPoint,
  type AsyncCopySeries,
} from './view-model';

const TEST = 'async-copy';
const CHART = 'blackwell-async-copy';

/**
 * A palette slot per value of each thing a series can stand for, so a load type, a stage count
 * or a warp count keeps its colour whatever else is selected.
 */
const SLOTS: Record<string, Record<number, number>> = {
  load_bytes: { 4: 0, 8: 1, 16: 2 },
  stages: { 4: 0, 8: 1, 12: 2, 16: 3 },
  load_warps: { 2: 0, 4: 1, 8: 2 },
};

/** "4", "1 to 4" for a run of whole numbers, or "64, 128 or 256". */
const oneOf = (values: readonly number[]) => {
  if (values.length === 1) return `${values[0]}`;
  const run =
    values.length > 2 && values.every((value, i) => i === 0 || value === values[i - 1] + 1);
  return run
    ? `${values[0]} to ${values.at(-1)}`
    : `${values.slice(0, -1).join(', ')} or ${values.at(-1)}`;
};

const EN = {
  aria: 'Blackwell asynchronous copy (LDGSTS) chart: throughput and latency by bytes in flight per SM',
  config: 'Chart',
  configTooltip:
    'The two sweeps of the benchmark, named for the FlashInfer kernels whose configurations they cover. MHA: 1 to 4 CTAs per SM, 1, 2 or 4 pipeline stages, 2 to 8 load warps and float, float2 or float4 loads. MLA: 1 CTA per SM and float4 loads with 4 to 16 stages and 2 to 8 load warps, around the 12 stages and 2 load warps of the MLA kernel.',
  configs: { mha: 'FlashInfer MHA Kernels', mla: 'FlashInfer MLA Kernels' },
  grouping: 'Connect points by',
  groupingTooltip:
    'Every configuration of the MLA sweep is a point. A line joins the points with the same number of pipeline stages, or of load warps, or runs along the highest throughput at each bytes in flight.',
  groupings: { stages: 'Pipeline stages', load_warps: 'Load warps', envelope: 'Max envelope' },
  titles: {
    'mha-throughput': 'Asynchronous copy (LDGSTS) throughput, FlashInfer MHA kernel configurations',
    'mla-throughput': 'Asynchronous copy (LDGSTS) throughput, FlashInfer MLA kernel configurations',
    'mha-latency': 'Asynchronous copy (LDGSTS) latency, FlashInfer MHA kernel configurations',
    'mla-latency': 'Asynchronous copy (LDGSTS) latency, FlashInfer MLA kernel configurations',
  },
  /** The benchmark configuration the plotted points have in common, and nothing else. */
  subtitle: ({ ctas_per_sm, threads_per_cta, stages, load_bytes }: AsyncCopyConfiguration) =>
    [
      `${oneOf(ctas_per_sm!)} ${ctas_per_sm!.at(-1) === 1 ? 'CTA' : 'CTAs'} per SM`,
      `${oneOf(threads_per_cta!)} threads per CTA`,
      stages === undefined
        ? 'one load per thread, no pipeline'
        : `${oneOf(stages)} pipeline stages`,
      `${oneOf(load_bytes!)} B loads`,
    ].join(' · '),
  sections: { load_bytes: 'Load type', stages: 'Pipeline stages', load_warps: 'Load warps' },
  labels: {
    load_bytes: ({ loadType, value }: AsyncCopySeries) => `${loadType} (${value} B)`,
    stages: ({ value }: AsyncCopySeries) => `${value} stages`,
    load_warps: ({ value, threads }: AsyncCopySeries) => `${value} warps (${threads} threads)`,
  },
  /** The one line of a chart that is not split into series. */
  lines: {
    'mha-throughput': 'Max envelope',
    'mla-throughput': 'Max envelope',
    'mha-latency': 'Min median envelope',
    'mla-latency': 'Median latency',
  },
  keyDots: 'Other configurations',
  configuration: (
    ctas: number,
    stages: number | null,
    warps: number,
    threads: number,
    bytes: number,
  ) =>
    [
      `${ctas} ${ctas === 1 ? 'CTA' : 'CTAs'} per SM`,
      ...(stages === null ? [] : [`${stages} ${stages === 1 ? 'stage' : 'stages'}`]),
      `${warps} ${warps === 1 ? 'warp' : 'warps'} (${threads} threads)`,
      `${bytes} B loads`,
    ].join(' · '),
  rate: 'LDGSTS per cycle (warp level)',
  spread: 'Fastest to slowest thread',
  mlaKernel: 'The configuration of the FlashInfer MLA kernel: 2 load warps and 12 stages.',
  csvNote: (title: string) => `Blackwell asynchronous copy (LDGSTS): ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

/** What the faint dots are: they share a series' colour and legend entry. */
function ScatterKey({ label }: { label: string }) {
  return (
    <div
      className="mt-2 flex items-center gap-2 text-3xs leading-tight text-muted-foreground"
      data-testid={`${CHART}-key`}
    >
      <svg width="24" height="12" viewBox="0 0 24 12" className="shrink-0" aria-hidden="true">
        <circle cx="6" cy="8" r="3" fill="currentColor" fillOpacity="0.4" />
        <circle cx="14" cy="4" r="3" fill="currentColor" fillOpacity="0.4" />
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function AsyncCopyContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', BLACKWELL_LOAD_METRICS);
  const [config, setConfig] = useChartChoice('u_config', ASYNC_COPY_CONFIGS);
  const [grouping, setGrouping] = useChartChoice('u_grouping', ASYNC_COPY_GROUPINGS);
  const selection = useMemo(() => ({ metric, config, grouping }), [metric, config, grouping]);
  const chart = asyncCopyChart(selection);
  const controls = asyncCopyControls(selection);
  const title = t.titles[chart];
  const latency = metric === 'latency_ns';

  const model = useMemo(() => asyncCopySeries(ASYNC_COPY_RESULT, selection), [selection]);
  const xAxis = useMemo(() => asyncCopyXAxis(ASYNC_COPY_RESULT, selection), [selection]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => {
        const { dimension: stands, value } = entry;
        const named = stands !== null && value !== null;
        return {
          key: entry.key,
          label: named ? t.labels[stands](entry) : t.lines[chart],
          section: named ? t.sections[stands] : undefined,
          color: trainium3SeriesColor(named ? SLOTS[stands][value] : 0, theme),
          points: entry.points,
          scatter: entry.scatter,
        };
      }),
    [model, chart, theme, t],
  );
  const dotted = model.some((entry) => entry.scatter.length > 0);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, configurations, flagged } = point as AsyncCopyPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    const measured = { label: shared.measured, value: blackwellCount(configurations) };
    return {
      title: shared.inFlight(formatBytes(point.x)),
      subtitle: t.configuration(
        number('ctas_per_sm'),
        latency ? null : number('stages'),
        number('load_warps'),
        number('threads_per_cta'),
        number('load_bytes'),
      ),
      metrics: latency
        ? [blackwellLatencyLine(row, shared), blackwellSpreadLine(row, t.spread, shared), measured]
        : [
            ...blackwellThroughputLines(row, shared),
            { label: t.rate, value: number('ldgsts_warp_instructions_per_cycle').toFixed(2) },
            measured,
          ],
      summary: flagged ? t.mlaKernel : undefined,
    };
  };

  return (
    <BytesInFlightView
      test={TEST}
      result={ASYNC_COPY_RESULT}
      chartId={CHART}
      aria={t.aria}
      chartSummary={[
        t.configs[config],
        shared.metrics[metric],
        ...(controls.grouping ? [t.groupings[grouping]] : []),
      ]}
      leadingControls={
        <Trn3Select
          id={`${CHART}-config`}
          label={t.config}
          tooltip={t.configTooltip}
          value={config}
          options={ASYNC_COPY_CONFIGS.map((value) => ({ value, label: t.configs[value] }))}
          onChange={setConfig}
          test={TEST}
          control="kernel_config"
        />
      }
      metric={{
        value: metric,
        options: blackwellLoadMetricOptions(shared),
        tooltip: shared.metricTooltip,
        onChange: setMetric,
      }}
      controls={
        controls.grouping && (
          <Trn3Select
            id={`${CHART}-grouping`}
            label={t.grouping}
            tooltip={t.groupingTooltip}
            value={grouping}
            options={ASYNC_COPY_GROUPINGS.map((value) => ({ value, label: t.groupings[value] }))}
            onChange={setGrouping}
            test={TEST}
            control="connect_points_by"
          />
        )
      }
      chartKey={`${chart}-${controls.grouping ? grouping : 'all'}`}
      title={title}
      subtitle={t.subtitle(asyncCopyConfiguration(ASYNC_COPY_RESULT, selection))}
      yLabel={shared.yLabels[metric]}
      xScale={xAxis.scale}
      xTicks={xAxis.ticks}
      // The unit once in the label and bare numbers at the ticks, as in the repository's figures.
      // The sizes are not evenly spaced: only the ticks that would collide are left out.
      xAxis={{ tickThinning: 'gap' }}
      // Each point is its own configuration: straight segments, as in the repository's figures.
      curve="linear"
      series={series}
      references={blackwellLoadReferenceLines(ASYNC_COPY_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      legendKey={dotted ? <ScatterKey label={t.keyDots} /> : undefined}
      csv={() => asyncCopyCsvTable(ASYNC_COPY_RESULT, selection)}
      csvNote={t.csvNote(title)}
    />
  );
}
