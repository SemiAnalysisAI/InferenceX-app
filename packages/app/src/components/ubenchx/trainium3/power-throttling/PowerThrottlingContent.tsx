'use client';

import { useEffect, useMemo, useState } from 'react';

import { Card } from '@/components/ui/card';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useChartChoice } from '@/hooks/useChartChoice';
import { track } from '@/lib/analytics/analytics';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Chart, trainium3Number, type Trainium3Chart } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { useTrainium3Theme } from '../use-trainium3-theme';
import { Trn3Select } from '../Trn3Select';
import {
  POWER_THROTTLING_RESULT,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';
import {
  POWER_METRIC_COLUMNS,
  POWER_METRICS,
  POWER_VIEW_PROFILES,
  POWER_VIEW_SCOPES,
  powerCsvTable,
  powerFigure,
  powerMetricIsPercent,
  powerXTicks,
  powerYTicks,
  type PowerMetric,
} from './view-model';

const TEST = 'power-throttling';
const CHART_ID = 'trainium3-power-throttling';
const CHIP: PowerScope = 'eight-neuroncores';
/** The clock whose peak is 100% of FLOP Utilization under both profiles. */
const REFERENCE_CLOCK: PowerClock = '2400mhz';
/** One x tick every this many seconds. */
const TICK_STEP_S: Record<PowerScope, number> = { 'eight-neuroncores': 20, 'one-neuroncore': 10 };

/**
 * A precision keeps one colour for its line and its band, both profiles and both scopes; BF16,
 * FP8 double-row and MXFP8 have the slots they have on the Matmul Performance graph.
 */
const PRECISION_SLOT: Record<PowerPrecision, number> = {
  bf16: 0,
  'fp8-double-row': 1,
  mxfp8: 2,
  mxfp4: 3,
};

const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${value.toFixed(1)}%`;
const seconds = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const level = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const number = (run: PowerRun, column: string) => trainium3Number(run.row, column)!;

const STRINGS = {
  en: {
    aria: 'Trainium3 power throttling chart: what each precision achieved over time, with a shaded region up to what the chip allowed, under the default profile or the clock-limited profile',
    profile: 'Profile',
    profileTooltip:
      'The power profile of the instance: the default one, with a 2.4 GHz Tensor Engine clock, or the clock-limited one, at 2.0 GHz.',
    profileOptions: { '2400mhz': 'Default', '2000mhz': 'Clock-limited' },
    metric: 'Y-axis',
    metricTooltip:
      'Throughput in TFLOP/s. FLOP Utilization: the throughput over the Tensor Engine peak at 2.4 GHz, under both profiles. Normalized FLOP Utilization: the throughput over the peak at the clock of the profile.',
    metricOptions: {
      throughput: 'Throughput',
      'flop-utilization': 'FLOP Utilization (%)',
      'normalized-flop-utilization': 'Normalized FLOP Utilization (%)',
    },
    scope: 'Scope',
    scopeTooltip:
      'What runs matmuls: all eight NeuronCores of 1 chip at once, which the chip throttles, or 1 NeuronCore alone, which it does not.',
    scopeOptions: { 'eight-neuroncores': 'Chip (8× NeuronCores)', 'one-neuroncore': 'NeuronCore' },
    titles: {
      throughput: 'Matmul throughput over time',
      'flop-utilization': 'Matmul FLOP utilization over time',
      'normalized-flop-utilization': 'Normalized matmul FLOP utilization over time',
    },
    scopeTitles: {
      'eight-neuroncores': '1 chip, 8 NeuronCores at once',
      'one-neuroncore': '1 NeuronCore alone',
    },
    subtitle: (scope: string, profile: string) =>
      `${scope} · ${profile} · trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · 2026-11-24`,
    panels: {
      '2400mhz': 'Default profile: 2.4 GHz Tensor Engine',
      '2000mhz': 'Clock-limited profile: 2.0 GHz Tensor Engine',
    },
    profiles: { '2400mhz': 'default profile', '2000mhz': 'clock-limited profile' },
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    xLabels: {
      'eight-neuroncores': 'Seconds since all 8 NeuronCores started',
      'one-neuroncore': 'Seconds since the NeuronCore started',
    },
    metricNames: {
      throughput: 'Throughput',
      'flop-utilization': 'FLOP Utilization',
      'normalized-flop-utilization': 'Normalized FLOP Utilization',
    },
    throughputAxis: 'Throughput (TFLOP/s)',
    percentAxis: (name: string, clock: string) =>
      `${name} (% of the Tensor Engine peak at ${clock})`,
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, k: string) => `${precision} (K=${k})`,
    keyLine: 'Line: achieved',
    keyBand: 'Shaded: up to what the chip allows',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, profile: string) =>
      `${precision} · ${scope} · ${profile}`,
    pairLabel: (name: string) => `${name}, achieved / allowed`,
    pair: (achieved: string, allowed: string) => `${achieved} / ${allowed}`,
    throughputValue: (value: string) => `${value} TFLOP/s`,
    levelLabel: 'Throttle level',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: (name: string) => `${name} across the eight NeuronCores`,
    meanLabel: (name: string, from: string, to: string) =>
      `Mean ${name}, ${from} to ${to} s, achieved / allowed`,
    probe: (start: string, sources: string) => `Profiler probe at ${start} s: ${sources}.`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    sentenceSeparator: ' ',
    flagSettling:
      'For about 1.5 s after a start the driver’s throttle level still includes idle time.',
    loading: 'Loading the run timelines…',
    loadError: 'The run timelines could not be loaded.',
    retry: 'Try again',
    csvNote:
      'Trainium3 power throttling: every 0.5 s sample of the sixteen runs (four precisions, 1 chip and 1 NeuronCore, 2.4 GHz and 2.0 GHz)',
  },
  // zh pending: the English of this view is still being settled, so the Chinese page shows the
  // English text for everything but a few unchanged strings until the one translation pass at
  // the end.
  zh: {
    aria: 'Trainium3 power throttling chart: what each precision achieved over time, with a shaded region up to what the chip allowed, under the default profile or the clock-limited profile',
    profile: 'Profile',
    profileTooltip:
      'The power profile of the instance: the default one, with a 2.4 GHz Tensor Engine clock, or the clock-limited one, at 2.0 GHz.',
    profileOptions: { '2400mhz': 'Default', '2000mhz': 'Clock-limited' },
    metric: 'Y-axis',
    metricTooltip:
      'Throughput in TFLOP/s. FLOP Utilization: the throughput over the Tensor Engine peak at 2.4 GHz, under both profiles. Normalized FLOP Utilization: the throughput over the peak at the clock of the profile.',
    metricOptions: {
      throughput: 'Throughput',
      'flop-utilization': 'FLOP Utilization (%)',
      'normalized-flop-utilization': 'Normalized FLOP Utilization (%)',
    },
    scope: 'Scope',
    scopeTooltip:
      'What runs matmuls: all eight NeuronCores of 1 chip at once, which the chip throttles, or 1 NeuronCore alone, which it does not.',
    scopeOptions: { 'eight-neuroncores': 'Chip (8× NeuronCores)', 'one-neuroncore': 'NeuronCore' },
    titles: {
      throughput: 'Matmul throughput over time',
      'flop-utilization': 'Matmul FLOP utilization over time',
      'normalized-flop-utilization': 'Normalized matmul FLOP utilization over time',
    },
    scopeTitles: {
      'eight-neuroncores': '1 chip, 8 NeuronCores at once',
      'one-neuroncore': '1 NeuronCore alone',
    },
    subtitle: (scope: string, profile: string) =>
      `${scope} · ${profile} · trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · 2026-11-24`,
    panels: {
      '2400mhz': 'Default profile: 2.4 GHz Tensor Engine',
      '2000mhz': 'Clock-limited profile: 2.0 GHz Tensor Engine',
    },
    profiles: { '2400mhz': 'default profile', '2000mhz': 'clock-limited profile' },
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    xLabels: {
      'eight-neuroncores': 'Seconds since all 8 NeuronCores started',
      'one-neuroncore': 'Seconds since the NeuronCore started',
    },
    metricNames: {
      throughput: 'Throughput',
      'flop-utilization': 'FLOP Utilization',
      'normalized-flop-utilization': 'Normalized FLOP Utilization',
    },
    throughputAxis: 'Throughput (TFLOP/s)',
    percentAxis: (name: string, clock: string) =>
      `${name} (% of the Tensor Engine peak at ${clock})`,
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, k: string) => `${precision} (K=${k})`,
    keyLine: 'Line: achieved',
    keyBand: 'Shaded: up to what the chip allows',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, profile: string) =>
      `${precision} · ${scope} · ${profile}`,
    pairLabel: (name: string) => `${name}, achieved / allowed`,
    pair: (achieved: string, allowed: string) => `${achieved} / ${allowed}`,
    throughputValue: (value: string) => `${value} TFLOP/s`,
    levelLabel: '降频等级',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: (name: string) => `${name} across the eight NeuronCores`,
    meanLabel: (name: string, from: string, to: string) =>
      `Mean ${name}, ${from} to ${to} s, achieved / allowed`,
    probe: (start: string, sources: string) => `Profiler probe at ${start} s: ${sources}.`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    sentenceSeparator: ' ',
    flagSettling: '启动后约 1.5 s 内，驱动给出的降频等级仍包含空闲时间。',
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

/** What the marks mean, under the legend's entries: a line with a shaded region above it. */
function MarkKey({ t }: { t: Strings }) {
  return (
    <div
      className="mt-2 space-y-1 text-3xs leading-tight text-muted-foreground"
      data-testid="trainium3-power-key"
    >
      <div className="flex items-center gap-2">
        <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0" aria-hidden="true">
          <line x1="1" y1="5" x2="23" y2="5" stroke="currentColor" strokeWidth="2.25" />
        </svg>
        <span>{t.keyLine}</span>
      </div>
      <div className="flex items-center gap-2">
        <svg width="24" height="10" viewBox="0 0 24 10" className="shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="22" height="8" fill="currentColor" fillOpacity="0.26" />
          <line x1="1" y1="1" x2="23" y2="1" stroke="currentColor" strokeWidth="1" />
        </svg>
        <span>{t.keyBand}</span>
      </div>
    </div>
  );
}

function PowerChart({
  t,
  timeline,
  scope,
  clock,
  metric,
}: {
  t: Strings;
  timeline: Trainium3Chart;
  scope: PowerScope;
  clock: PowerClock;
  metric: PowerMetric;
}) {
  const theme = useTrainium3Theme();

  const figure = useMemo(
    () => powerFigure(timeline, scope, clock, metric),
    [timeline, scope, clock, metric],
  );
  const modelByKey = useMemo(
    () => new Map(figure.series.map((entry) => [entry.key, entry])),
    [figure],
  );

  const series = useMemo<Trn3Series[]>(
    () =>
      figure.series.map((entry) => ({
        key: entry.key,
        label: t.legend(t.precisions[entry.run.precision], String(number(entry.run, 'k'))),
        section: t.scopeNames[scope],
        color: trainium3SeriesColor(PRECISION_SLOT[entry.run.precision], theme),
        // Sampled every 0.5 s: markers would cover the line.
        marker: 'none',
        // Every point carries the allowed value: the chart shades from the line up to it.
        points: entry.points,
      })),
    [figure, scope, theme, t],
  );

  const xTicks = useMemo(() => powerXTicks(figure, TICK_STEP_S[scope]), [figure, scope]);
  const yTicks = useMemo(() => powerYTicks(figure), [figure]);

  /** An achieved value and its allowed value, in the unit of a y axis. */
  const pair = (of: PowerMetric, achieved: number, allowed: number) =>
    powerMetricIsPercent(of)
      ? t.pair(percent(achieved), percent(allowed))
      : t.throughputValue(t.pair(one(achieved), one(allowed)));

  const tooltip = (point: Trn3Point, drawn: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const cell = (column: string) => trainium3Number(row, column)!;
    const { run, mean } = modelByKey.get(drawn.key)!;
    return {
      title: t.tooltipTitle(cell('time_s').toFixed(1)),
      subtitle: t.tooltipSubtitle(
        t.precisions[run.precision],
        t.scopeNames[run.scope],
        t.profiles[run.clock],
      ),
      metrics: [
        // The y axis on the graph first, then the other two.
        ...[metric, ...POWER_METRICS.filter((other) => other !== metric)].map((of) => ({
          label: t.pairLabel(t.metricNames[of]),
          value: pair(
            of,
            cell(POWER_METRIC_COLUMNS[of].achieved),
            cell(POWER_METRIC_COLUMNS[of].allowed),
          ),
        })),
        { label: t.levelLabel, value: t.levelValue(level(cell('level_255'))) },
        ...(run.scope === CHIP
          ? [
              {
                label: t.coreRangeLabel(t.metricNames['normalized-flop-utilization']),
                value: `${percent(cell('utilization_min_pct'))}–${percent(cell('utilization_max_pct'))}`,
              },
            ]
          : []),
        {
          label: t.meanLabel(
            t.metricNames[metric],
            seconds(number(run, 'window_from_s')),
            seconds(number(run, 'window_to_s')),
          ),
          value: pair(metric, mean.achieved, mean.allowed),
        },
      ],
      // The sources are a long line, so they go where the card wraps its text.
      summary: [
        t.probe(
          seconds(number(run, 'window_to_s')),
          run.probe.sources
            .map((source) => t.probeSource(source.source, percent(source.sharePct)))
            .join(t.probeSeparator),
        ),
        ...(row.level_settling === true ? [t.flagSettling] : []),
      ].join(t.sentenceSeparator),
    };
  };

  return (
    <Trn3LineChart
      // The chart stays when the profile changes, so the lines and bands move to the other
      // profile's values on the same axes; another scope or y axis is another chart.
      key={`${scope}-${metric}`}
      motion
      chartId={CHART_ID}
      test={TEST}
      series={series}
      curve="linear"
      x={{
        label: t.xLabels[scope],
        scale: 'linear',
        domain: figure.xDomain,
        tickValues: xTicks,
        tickFormat: String,
      }}
      y={{
        label: powerMetricIsPercent(metric)
          ? t.percentAxis(
              t.metricNames[metric],
              t.clocks[metric === 'flop-utilization' ? REFERENCE_CLOCK : clock],
            )
          : t.throughputAxis,
        scale: 'linear',
        domain: figure.yDomain,
        tickValues: yTicks,
        tickFormat: powerMetricIsPercent(metric) ? String : undefined,
      }}
      tooltip={tooltip}
      legendKey={<MarkKey t={t} />}
      csv={() => ({
        ...powerCsvTable(timeline),
        notes: [t.csvNote, ...POWER_THROTTLING_RESULT.metadata.sources.map((source) => source.url)],
      })}
      caption={
        <div className="md:pr-64">
          <Heading as="h2" level="card">
            {t.titles[metric]}
            <HeadingQualifier>{t.subtitle(t.scopeTitles[scope], t.panels[clock])}</HeadingQualifier>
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
  const [clock, setClock] = useChartChoice('u_clock', POWER_VIEW_PROFILES);
  const [metric, setMetric] = useChartChoice('u_metric', POWER_METRICS);
  const [scope, setScope] = useChartChoice('u_scope', POWER_VIEW_SCOPES);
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
        chartSummary={[t.profileOptions[clock], t.metricOptions[metric], t.scopeOptions[scope]]}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-power-profile"
              label={t.profile}
              tooltip={t.profileTooltip}
              value={clock}
              options={POWER_VIEW_PROFILES.map((value) => ({
                value,
                label: t.profileOptions[value],
              }))}
              onChange={setClock}
              test={TEST}
              control="profile"
            />
            <Trn3Select
              id="trainium3-power-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={POWER_METRICS.map((value) => ({ value, label: t.metricOptions[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            <Trn3Select
              id="trainium3-power-scope"
              label={t.scope}
              tooltip={t.scopeTooltip}
              value={scope}
              options={POWER_VIEW_SCOPES.map((value) => ({ value, label: t.scopeOptions[value] }))}
              onChange={setScope}
              test={TEST}
              control="scope"
            />
          </>
        }
      />

      {timelines.status === 'ready' ? (
        <PowerChart t={t} timeline={timelines.chart} scope={scope} clock={clock} metric={metric} />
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
