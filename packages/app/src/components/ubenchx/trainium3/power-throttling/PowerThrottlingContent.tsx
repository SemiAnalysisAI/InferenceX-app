'use client';

import { useEffect, useMemo, useState } from 'react';

import { Card } from '@/components/ui/card';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Chart, trainium3Number, type Trainium3Chart } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import {
  POWER_CLOCKS,
  POWER_THROTTLING_RESULT,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';
import {
  POWER_METRICS,
  powerCsvTable,
  powerReferences,
  powerSeries,
  type PowerMetric,
  type PowerSeries,
} from './view-model';

const TEST = 'power-throttling';
const CHART_ID = 'trainium3-power-throttling';
const CHIP: PowerScope = 'eight-neuroncores';

/**
 * A precision keeps one colour for 1 chip and for 1 NeuronCore; BF16, FP8 double-row and MXFP8
 * have the slots they have on the Matmul Performance graph. The scope is the line style, as on
 * the HBM graph: 1 chip solid, 1 NeuronCore dashed.
 */
const PRECISION_SLOT: Record<PowerPrecision, number> = {
  bf16: 0,
  'fp8-double-row': 1,
  mxfp8: 2,
  mxfp4: 3,
};
const ONE_NEURONCORE_DASH = '6 4';

const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${value.toFixed(1)}%`;
const seconds = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const level = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const number = (run: PowerRun, column: string) => trainium3Number(run.row, column)!;

const STRINGS = {
  en: {
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization, allowed rate and throughput over time for 1 chip and 1 NeuronCore',
    metric: 'Y-axis',
    metricTooltip:
      'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the chip’s own counters. The allowed rate is the driver’s throttle level, where 255 of 255 is full rate. Throughput is the counters’ TFLOP/s divided by the NeuronCores that run.',
    metrics: {
      utilization_pct: 'Tensor Engine utilization (MFU)',
      allowed_pct: 'Allowed rate (throttle level)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    clock: 'Tensor Engine clock',
    clockTooltip:
      'The Tensor Engine clock of the runs on the graph: 2.4 GHz, the node as it was found, or 2.0 GHz under the clock-limited profile 2.0ghz_tpb_1.2ghz_soc. Percentages are of the peak at the selected clock; throughput in TFLOP/s compares the two clocks directly.',
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    titles: {
      utilization_pct: (clock: string) =>
        `Tensor Engine utilization (MFU) under sustained matmul at ${clock}`,
      allowed_pct: (clock: string) =>
        `Tensor Engine allowed rate (throttle level) under sustained matmul at ${clock}`,
      tflops_per_neuroncore: (clock: string) =>
        `Sustained matmul throughput per NeuronCore at ${clock}`,
    },
    subtitles: {
      '2400mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · node as found (MXFP4: profile 2.4ghz_tpb_1.2ghz_soc) · 2026-11-24',
      '2000mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · profile 2.0ghz_tpb_1.2ghz_soc · 2026-11-24',
    },
    xLabel: 'Seconds since the kernels started',
    yLabels: {
      utilization_pct: 'Tensor Engine utilization (MFU, % of peak)',
      allowed_pct: 'Allowed rate (% of full rate)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, scope: string) => `${precision} (${scope})`,
    values: {
      utilization_pct: percent,
      allowed_pct: percent,
      tflops_per_neuroncore: (value: number) => `${one(value)} TFLOP/s`,
    },
    references: {
      full: {
        utilization_pct: '100% MFU: the model peak',
        allowed_pct: '100%: throttle level 255 of 255',
      },
      peak: (names: string, value: string) => `${names} peak: ${value} TFLOP/s`,
      window: (from: string) => `1 chip: mean from ${from} s`,
    },
    and: ' and ',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, clock: string) =>
      `${precision} · ${scope} · ${clock}`,
    utilizationLabel: 'Utilization (MFU)',
    allowedLabel: 'Allowed rate',
    levelLabel: 'Throttle level',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: 'Across the eight NeuronCores',
    throughputLabel: 'Throughput per NeuronCore',
    meanLabel: (from: string, to: string) => `Mean, ${from} to ${to} s`,
    probeLabel: (start: string) => `Profiler probe at ${start} s`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    flagSettling:
      'For about 1.5 s after a start the driver’s throttle level still includes idle time.',
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    loading: 'Loading the run timelines…',
    loadError: 'The run timelines could not be loaded.',
    retry: 'Try again',
    csvNote:
      'Trainium3 power throttling: every 0.5 s sample of the sixteen runs (four precisions, 1 chip and 1 NeuronCore, 2.4 GHz and 2.0 GHz)',
  },
  // zh pending: the English of this view is still being settled. Keys whose text is new or
  // changed hold the English text until the one translation pass at the end.
  zh: {
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization, allowed rate and throughput over time for 1 chip and 1 NeuronCore',
    metric: 'Y-axis',
    metricTooltip:
      'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the chip’s own counters. The allowed rate is the driver’s throttle level, where 255 of 255 is full rate. Throughput is the counters’ TFLOP/s divided by the NeuronCores that run.',
    metrics: {
      utilization_pct: 'Tensor Engine utilization (MFU)',
      allowed_pct: 'Allowed rate (throttle level)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    clock: 'Tensor Engine clock',
    clockTooltip:
      'The Tensor Engine clock of the runs on the graph: 2.4 GHz, the node as it was found, or 2.0 GHz under the clock-limited profile 2.0ghz_tpb_1.2ghz_soc. Percentages are of the peak at the selected clock; throughput in TFLOP/s compares the two clocks directly.',
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    titles: {
      utilization_pct: (clock: string) =>
        `Tensor Engine utilization (MFU) under sustained matmul at ${clock}`,
      allowed_pct: (clock: string) =>
        `Tensor Engine allowed rate (throttle level) under sustained matmul at ${clock}`,
      tflops_per_neuroncore: (clock: string) =>
        `Sustained matmul throughput per NeuronCore at ${clock}`,
    },
    subtitles: {
      '2400mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · node as found (MXFP4: profile 2.4ghz_tpb_1.2ghz_soc) · 2026-11-24',
      '2000mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · profile 2.0ghz_tpb_1.2ghz_soc · 2026-11-24',
    },
    xLabel: 'Seconds since the kernels started',
    yLabels: {
      utilization_pct: 'Tensor Engine utilization (MFU, % of peak)',
      allowed_pct: 'Allowed rate (% of full rate)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, scope: string) => `${precision} (${scope})`,
    values: {
      utilization_pct: percent,
      allowed_pct: percent,
      tflops_per_neuroncore: (value: number) => `${one(value)} TFLOP/s`,
    },
    references: {
      full: {
        utilization_pct: '100% MFU: the model peak',
        allowed_pct: '100%: throttle level 255 of 255',
      },
      peak: (names: string, value: string) => `${names} peak: ${value} TFLOP/s`,
      window: (from: string) => `1 chip: mean from ${from} s`,
    },
    and: ' and ',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, clock: string) =>
      `${precision} · ${scope} · ${clock}`,
    utilizationLabel: 'Utilization (MFU)',
    allowedLabel: 'Allowed rate',
    levelLabel: '降频等级',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: '八个 NeuronCore 的范围',
    throughputLabel: 'Throughput per NeuronCore',
    meanLabel: (from: string, to: string) => `Mean, ${from} to ${to} s`,
    probeLabel: (start: string) => `Profiler probe at ${start} s`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    flagSettling: '启动后约 1.5 s 内，驱动给出的降频等级仍包含空闲时间。',
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    loading: '正在加载各次运行的时间线…',
    loadError: '各次运行的时间线加载失败。',
    retry: '重试',
    csvNote:
      'Trainium3 power throttling: every 0.5 s sample of the sixteen runs (four precisions, 1 chip and 1 NeuronCore, 2.4 GHz and 2.0 GHz)',
  },
} as const;

type Strings = (typeof STRINGS)['en' | 'zh'];

type Timelines =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; chart: Trainium3Chart };

/** The card shown until the timelines arrive, or when they fail to. */
function TimelinesPending({
  t,
  failed,
  onRetry,
}: {
  t: Strings;
  failed: boolean;
  onRetry: () => void;
}) {
  return (
    <section>
      <Card data-testid="trainium3-power-throttling-pending">
        {failed ? (
          <div
            role="alert"
            className="flex h-[440px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground"
          >
            <p>{t.loadError}</p>
            <button
              type="button"
              className="rounded-md border border-border px-3 py-1.5 text-foreground hover:bg-muted"
              onClick={onRetry}
            >
              {t.retry}
            </button>
          </div>
        ) : (
          <p
            role="status"
            className="flex h-[440px] items-center justify-center text-sm text-muted-foreground"
          >
            {t.loading}
          </p>
        )}
      </Card>
    </section>
  );
}

function PowerChart({
  t,
  timeline,
  metric,
  clock,
}: {
  t: Strings;
  timeline: Trainium3Chart;
  metric: PowerMetric;
  clock: PowerClock;
}) {
  const theme = useTrainium3Theme();
  const phone = useIsMobileViewport();

  const model = useMemo(() => powerSeries(timeline, metric, clock), [timeline, metric, clock]);
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);
  const value = t.values[metric];

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.legend(t.precisions[entry.run.precision], t.scopeNames[entry.run.scope]),
        color: trainium3SeriesColor(PRECISION_SLOT[entry.run.precision], theme),
        dash: entry.run.scope === CHIP ? undefined : ONE_NEURONCORE_DASH,
        // Sampled every 0.5 s: markers would cover the line and its dash pattern.
        marker: 'none',
        points: entry.points,
      })),
    [model, theme, t, value],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      powerReferences(model, metric).map((reference) => {
        if (reference.kind === 'window')
          return {
            key: reference.key,
            value: reference.value,
            axis: 'x',
            label: t.references.window(seconds(reference.value)),
            series: reference.series,
          };
        if (reference.kind === 'peak')
          return {
            key: reference.key,
            value: reference.value,
            label: t.references.peak(
              reference.precisions!.map((precision) => t.precisions[precision]).join(t.and),
              one(reference.value),
            ),
            series: reference.series,
          };
        return {
          key: reference.key,
          value: reference.value,
          label: t.references.full[metric === 'allowed_pct' ? 'allowed_pct' : 'utilization_pct'],
        };
      }),
    [model, metric, t],
  );

  // A tick every 30 s (every 60 s on a phone) up to the last drawn sample.
  const ticks = useMemo(() => {
    const last = Math.max(...model.flatMap((entry) => entry.points.map((point) => point.x)));
    const step = phone ? 60 : 30;
    return Array.from({ length: Math.floor(last / step) + 1 }, (_, index) => index * step);
  }, [model, phone]);

  const tooltip = (point: Trn3Point, drawn: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const cell = (column: string) => trainium3Number(row, column)!;
    const entry: PowerSeries = modelByKey.get(drawn.key)!;
    const { run } = entry;
    const chip = run.scope === CHIP;
    const utilization = { label: t.utilizationLabel, value: percent(cell('utilization_pct')) };
    const allowed = { label: t.allowedLabel, value: percent(cell('allowed_pct')) };
    const throughput = {
      label: t.throughputLabel,
      value: t.values.tflops_per_neuroncore(cell('tflops_per_neuroncore')),
    };
    const rest = {
      utilization_pct: [allowed, throughput],
      allowed_pct: [utilization, throughput],
      tflops_per_neuroncore: [utilization, allowed],
    }[metric];
    // The plotted quantity leads.
    const lead = {
      utilization_pct: utilization,
      allowed_pct: allowed,
      tflops_per_neuroncore: throughput,
    }[metric];
    return {
      title: t.tooltipTitle(cell('time_s').toFixed(1)),
      subtitle: t.tooltipSubtitle(
        t.precisions[run.precision],
        t.scopeNames[run.scope],
        t.clocks[run.clock],
      ),
      metrics: [
        lead,
        ...rest,
        { label: t.levelLabel, value: t.levelValue(level(cell('level_255'))) },
        ...(chip
          ? [
              {
                label: t.coreRangeLabel,
                value: `${percent(cell('utilization_min_pct'))}–${percent(cell('utilization_max_pct'))}`,
              },
            ]
          : []),
        {
          label: t.meanLabel(
            seconds(number(run, 'window_from_s')),
            seconds(number(run, 'window_to_s')),
          ),
          value: value(entry.mean),
        },
        {
          label: t.probeLabel(seconds(number(run, 'window_to_s'))),
          value: run.probe.sources
            .map((source) => t.probeSource(source.source, percent(source.sharePct)))
            .join(t.probeSeparator),
        },
      ],
      summary: row.level_settling === true ? t.flagSettling : undefined,
    };
  };

  return (
    <Trn3LineChart
      key={`${metric}-${clock}`}
      chartId={CHART_ID}
      test={TEST}
      series={series}
      curve="linear"
      x={{ label: t.xLabel, scale: 'linear', tickValues: ticks, tickFormat: String }}
      y={{ label: t.yLabels[metric], scale: 'linear', tickFormat: String }}
      references={references}
      tooltip={tooltip}
      instructions={t.instructions}
      csv={() => ({
        ...powerCsvTable(timeline),
        notes: [t.csvNote, ...POWER_THROTTLING_RESULT.metadata.sources.map((source) => source.url)],
      })}
      caption={
        <div className="md:pr-24">
          <Heading as="h2" level="card">
            {t.titles[metric](t.clocks[clock])}
            <HeadingQualifier>{t.subtitles[clock]}</HeadingQualifier>
          </Heading>
        </div>
      }
      footer={<Trn3Footer result={POWER_THROTTLING_RESULT} />}
    />
  );
}

export function PowerThrottlingContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [metric, setMetric] = useState<PowerMetric>('utilization_pct');
  const [clock, setClock] = useState<PowerClock>('2400mhz');
  const [timelines, setTimelines] = useState<Timelines>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  // The timelines are about 0.7 MB, so they arrive after the page instead of with it.
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const module = await import('./timelines');
        if (current)
          setTimelines({
            status: 'ready',
            chart: trainium3Chart(module.POWER_THROTTLING_TIMELINES, 'timeline'),
          });
      } catch {
        if (current) setTimelines({ status: 'error' });
      }
    };
    void load();
    return () => {
      current = false;
    };
  }, [attempt]);

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-power-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={POWER_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            <Trn3Select
              id="trainium3-power-clock"
              label={t.clock}
              tooltip={t.clockTooltip}
              value={clock}
              options={POWER_CLOCKS.map((value) => ({ value, label: t.clocks[value] }))}
              onChange={setClock}
              test={TEST}
              control="clock"
            />
          </>
        }
      />

      {timelines.status === 'ready' ? (
        <PowerChart t={t} timeline={timelines.chart} metric={metric} clock={clock} />
      ) : (
        <TimelinesPending
          t={t}
          failed={timelines.status === 'error'}
          onRetry={() => {
            setTimelines({ status: 'loading' });
            setAttempt((value) => value + 1);
            track('ubenchx_timelines_retried', { test: TEST });
          }}
        />
      )}
    </div>
  );
}
