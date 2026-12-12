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
  type Trn3Panel,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import {
  POWER_THROTTLING_RESULT,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';
import {
  POWER_PLOTTED,
  POWER_VIEW_SCOPES,
  powerCsvTable,
  powerFigure,
  powerPanelTime,
  powerXTicks,
  powerYTicks,
  type PowerSeries,
} from './view-model';

const TEST = 'power-throttling';
const CHART_ID = 'trainium3-power-throttling';
const CHIP: PowerScope = 'eight-neuroncores';
/** The clock whose peak is 100% on the y axis: the runs at it need no second scale in a label. */
const REFERENCE_CLOCK: PowerClock = '2400mhz';
/** One x tick every this many seconds of a panel. */
const TICK_STEP_S: Record<PowerScope, number> = { 'eight-neuroncores': 20, 'one-neuroncore': 10 };
/** Below this width two panels are too narrow to read, so a narrow screen scrolls the plot. */
const MIN_PLOT_WIDTH = 720;

/**
 * A precision keeps one colour in both panels and for both scopes; BF16, FP8 double-row and MXFP8
 * have the slots they have on the Matmul Performance graph.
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
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization and the allowed rate over time, under the default profile and the clock-limited profile',
    scope: 'Scope',
    scopeTooltip:
      'What runs matmuls: all eight NeuronCores of 1 chip at once, which the chip throttles, or 1 NeuronCore alone, which it does not.',
    scopeOptions: { 'eight-neuroncores': 'Chip (8× NeuronCores)', 'one-neuroncore': 'NeuronCore' },
    titles: {
      'eight-neuroncores': 'Full-chip matmul utilization (MFU) over time: 8 NeuronCores at once',
      'one-neuroncore': 'Matmul utilization (MFU) over time: 1 NeuronCore alone',
    },
    subtitle: (from: string) =>
      `trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · 2026-11-24 · labels: means from ${from} s on`,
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
    yLabel: (clock: string) => `% of the Tensor Engine peak at ${clock}`,
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, k: string) => `${precision} (K=${k})`,
    keyLine: (clock: string) => `Line: MFU, the TFLOP/s over the peak at ${clock}`,
    keyBand: 'Band: up to the rate the chip allows',
    endLabel: (mfu: string, allowed: string) => `MFU ${mfu} · allowed ${allowed}`,
    endLabelOwnClock: (ownMfu: string, ownAllowed: string, clock: string, mfu: string) =>
      `MFU ${ownMfu}, allowed ${ownAllowed} of the ${clock} rate · MFU ${mfu}`,
    endLabelShort: (mfu: string) => `MFU ${mfu}`,
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, profile: string) =>
      `${precision} · ${scope} · ${profile}`,
    utilizationLabel: (clock: string) => `MFU (of the ${clock} peak)`,
    allowedLabel: (clock: string) => `Allowed rate (of the ${clock} peak)`,
    ownUtilizationLabel: (clock: string) => `MFU, of the ${clock} rate`,
    ownAllowedLabel: (clock: string) => `Allowed, of the ${clock} rate`,
    levelLabel: 'Throttle level',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: (clock: string) => `MFU across the eight NeuronCores (of the ${clock} rate)`,
    throughputLabel: 'Throughput per NeuronCore',
    throughputValue: (value: string) => `${value} TFLOP/s`,
    meanLabel: (from: string, to: string) => `Mean MFU, ${from} to ${to} s`,
    probe: (start: string, sources: string) => `Profiler probe at ${start} s: ${sources}.`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    sentenceSeparator: ' ',
    flagSettling:
      'For about 1.5 s after a start the driver’s throttle level still includes idle time.',
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    scrollHint: 'Scroll sideways to see both profiles',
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
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization and the allowed rate over time, under the default profile and the clock-limited profile',
    scope: 'Scope',
    scopeTooltip:
      'What runs matmuls: all eight NeuronCores of 1 chip at once, which the chip throttles, or 1 NeuronCore alone, which it does not.',
    scopeOptions: { 'eight-neuroncores': 'Chip (8× NeuronCores)', 'one-neuroncore': 'NeuronCore' },
    titles: {
      'eight-neuroncores': 'Full-chip matmul utilization (MFU) over time: 8 NeuronCores at once',
      'one-neuroncore': 'Matmul utilization (MFU) over time: 1 NeuronCore alone',
    },
    subtitle: (from: string) =>
      `trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · 2026-11-24 · labels: means from ${from} s on`,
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
    yLabel: (clock: string) => `% of the Tensor Engine peak at ${clock}`,
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, k: string) => `${precision} (K=${k})`,
    keyLine: (clock: string) => `Line: MFU, the TFLOP/s over the peak at ${clock}`,
    keyBand: 'Band: up to the rate the chip allows',
    endLabel: (mfu: string, allowed: string) => `MFU ${mfu} · allowed ${allowed}`,
    endLabelOwnClock: (ownMfu: string, ownAllowed: string, clock: string, mfu: string) =>
      `MFU ${ownMfu}, allowed ${ownAllowed} of the ${clock} rate · MFU ${mfu}`,
    endLabelShort: (mfu: string) => `MFU ${mfu}`,
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, profile: string) =>
      `${precision} · ${scope} · ${profile}`,
    utilizationLabel: (clock: string) => `MFU (of the ${clock} peak)`,
    allowedLabel: (clock: string) => `Allowed rate (of the ${clock} peak)`,
    ownUtilizationLabel: (clock: string) => `MFU, of the ${clock} rate`,
    ownAllowedLabel: (clock: string) => `Allowed, of the ${clock} rate`,
    levelLabel: '降频等级',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: (clock: string) => `MFU across the eight NeuronCores (of the ${clock} rate)`,
    throughputLabel: 'Throughput per NeuronCore',
    throughputValue: (value: string) => `${value} TFLOP/s`,
    meanLabel: (from: string, to: string) => `Mean MFU, ${from} to ${to} s`,
    probe: (start: string, sources: string) => `Profiler probe at ${start} s: ${sources}.`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    sentenceSeparator: ' ',
    flagSettling: '启动后约 1.5 s 内，驱动给出的降频等级仍包含空闲时间。',
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    scrollHint: 'Scroll sideways to see both profiles',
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

/** What the marks mean, under the legend's entries: a line with a band above it. */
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
        <span>{t.keyLine(t.clocks[REFERENCE_CLOCK])}</span>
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

/**
 * A run's means after the throttle has settled, as the published figure labels them: MFU and the
 * allowed rate. A run at another clock than the reference gives both against its own clock's
 * rate first, then the MFU on the axis' scale (plot_mfu.py:93-97).
 */
function runLabel(t: Strings, run: PowerRun): { text: string; short: string } {
  const mfu = percent(number(run, POWER_PLOTTED.utilization));
  const text =
    run.clock === REFERENCE_CLOCK
      ? t.endLabel(mfu, percent(number(run, POWER_PLOTTED.allowed)))
      : t.endLabelOwnClock(
          percent(number(run, 'utilization_pct')),
          percent(number(run, 'allowed_pct')),
          t.clocks[run.clock],
          mfu,
        );
  return { text, short: t.endLabelShort(mfu) };
}

function PowerChart({
  t,
  timeline,
  scope,
}: {
  t: Strings;
  timeline: Trainium3Chart;
  scope: PowerScope;
}) {
  const theme = useTrainium3Theme();
  const narrow = useIsMobileViewport();

  const figure = useMemo(() => powerFigure(timeline, scope), [timeline, scope]);
  const modelByKey = useMemo(
    () => new Map(figure.series.map((entry) => [entry.key, entry])),
    [figure],
  );
  const reference = t.clocks[REFERENCE_CLOCK];

  const series = useMemo<Trn3Series[]>(
    () =>
      figure.series.map((entry) => ({
        key: entry.key,
        // One legend entry per precision, for its run in each panel.
        group: entry.run.precision,
        label: t.legend(t.precisions[entry.run.precision], String(number(entry.run, 'k'))),
        section: t.scopeNames[scope],
        color: trainium3SeriesColor(PRECISION_SLOT[entry.run.precision], theme),
        // Sampled every 0.5 s: markers would cover the line.
        marker: 'none',
        endLabel: { y: entry.labelY, ...runLabel(t, entry.run) },
        points: entry.points,
      })),
    [figure, scope, theme, t],
  );

  const panels = useMemo<Trn3Panel[]>(
    () =>
      figure.panels.map((panel) => ({
        key: panel.clock,
        title: t.panels[panel.clock],
        from: panel.offset,
        to: panel.offset + figure.span,
      })),
    [figure, t],
  );

  const xTicks = useMemo(() => powerXTicks(figure, TICK_STEP_S[scope]), [figure, scope]);
  const yTicks = useMemo(() => powerYTicks(figure), [figure]);

  const tooltip = (point: Trn3Point, drawn: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const cell = (column: string) => trainium3Number(row, column)!;
    const entry: PowerSeries = modelByKey.get(drawn.key)!;
    const { run } = entry;
    const own = t.clocks[run.clock];
    return {
      title: t.tooltipTitle(cell('time_s').toFixed(1)),
      subtitle: t.tooltipSubtitle(
        t.precisions[run.precision],
        t.scopeNames[run.scope],
        t.panels[run.clock],
      ),
      metrics: [
        { label: t.utilizationLabel(reference), value: percent(cell(POWER_PLOTTED.utilization)) },
        { label: t.allowedLabel(reference), value: percent(cell(POWER_PLOTTED.allowed)) },
        ...(run.clock === REFERENCE_CLOCK
          ? []
          : [
              { label: t.ownUtilizationLabel(own), value: percent(cell('utilization_pct')) },
              { label: t.ownAllowedLabel(own), value: percent(cell('allowed_pct')) },
            ]),
        { label: t.levelLabel, value: t.levelValue(level(cell('level_255'))) },
        {
          label: t.throughputLabel,
          value: t.throughputValue(one(cell('tflops_per_neuroncore'))),
        },
        ...(run.scope === CHIP
          ? [
              {
                label: t.coreRangeLabel(own),
                value: `${percent(cell('utilization_min_pct'))}–${percent(cell('utilization_max_pct'))}`,
              },
            ]
          : []),
        {
          label: t.meanLabel(
            seconds(number(run, 'window_from_s')),
            seconds(number(run, 'window_to_s')),
          ),
          value: percent(number(run, POWER_PLOTTED.utilization)),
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
      key={scope}
      chartId={CHART_ID}
      test={TEST}
      series={series}
      curve="linear"
      panels={panels}
      x={{
        label: t.xLabels[scope],
        scale: 'linear',
        domain: figure.xDomain,
        tickValues: xTicks,
        tickFormat: (value) => String(powerPanelTime(figure, value)),
      }}
      y={{
        label: t.yLabel(reference),
        scale: 'linear',
        domain: figure.yDomain,
        tickValues: yTicks,
        tickFormat: String,
      }}
      tooltip={tooltip}
      instructions={t.instructions}
      legendKey={<MarkKey t={t} />}
      scrollable={{ minWidth: MIN_PLOT_WIDTH, label: t.scrollHint, enabled: narrow }}
      csv={() => ({
        ...powerCsvTable(timeline),
        notes: [t.csvNote, ...POWER_THROTTLING_RESULT.metadata.sources.map((source) => source.url)],
      })}
      caption={
        <div className="md:pr-24">
          <Heading as="h2" level="card">
            {t.titles[scope]}
            <HeadingQualifier>
              {t.subtitle(seconds(number(figure.series[0].run, 'window_from_s')))}
            </HeadingQualifier>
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
  const [scope, setScope] = useState<PowerScope>(CHIP);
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
        }
      />

      {timelines.status === 'ready' ? (
        <PowerChart t={t} timeline={timelines.chart} scope={scope} />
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
