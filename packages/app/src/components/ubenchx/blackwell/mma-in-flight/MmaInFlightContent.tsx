'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Number } from '../../trainium3/dataset';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { Trn3Select } from '../../trainium3/Trn3Select';
import { blackwellCount, blackwellPercent } from '../units';
import { MMA_IN_FLIGHT_RESULT } from './result';
import {
  IN_FLIGHT_DEFAULT,
  IN_FLIGHT_METRICS,
  IN_FLIGHT_MODES,
  IN_FLIGHT_PRECISIONS,
  inFlightChartId,
  inFlightConfiguration,
  inFlightCsvTable,
  inFlightReference,
  inFlightSeries,
  inFlightTicks,
  inFlightYAxis,
  type InFlightConfiguration,
  type InFlightMetric,
  type InFlightMode,
  type InFlightPoint,
  type InFlightPrecision,
} from './view-model';

const TEST = 'mma-in-flight';
const CHART = 'blackwell-mma-in-flight';

const EN = {
  aria: 'Blackwell tensor core chart: throughput, latency and FLOP utilization by the number of in-flight MMA instructions',
  precision: 'Input Precision',
  precisionTooltip:
    'The bit width of the A and B operands of the MMA. 16-bit is BF16. 8-bit is the best of E4M3, S8 and MXF8, and 4-bit the best of F4 and MXF4, at each point.',
  mode: 'MMA Mode',
  modeTooltip:
    '1SM runs the MMA on the tensor core of one SM. 2SM runs one MMA across the tensor cores of the two SMs of a cluster, on twice the M.',
  metric: 'Y-axis',
  metricTooltip:
    'Throughput is the FLOPs the tensor core completes per SM clock cycle. Latency is the cycles from issuing a burst of that many MMAs until the last of them has completed, commit and barrier wait included. FLOP Utilization is the throughput as a percentage of the peak of the precision and mode.',
  precisions: { '4-bit': '4-bit', '8-bit': '8-bit', '16-bit': '16-bit' },
  modes: { '1sm': '1SM', '2sm': '2SM' },
  metrics: {
    throughput_flops_per_cycle: 'Throughput',
    latency_cycles: 'Latency',
    flop_utilization_pct: 'FLOP Utilization (%)',
  },
  titles: {
    throughput_flops_per_cycle: 'Throughput vs. in-flight instructions',
    latency_cycles: 'Latency vs. in-flight instructions',
    flop_utilization_pct: 'FLOP utilization vs. in-flight instructions',
  },
  title: (measure: string, precision: string, mode: string) =>
    `${measure}: ${precision} formats, ${mode} MMA`,
  subtitle: (c: InFlightConfiguration) =>
    [
      `${c.ab_layout} layout`,
      c.cluster_ctas === 1 ? '1 CTA' : `${c.cluster_ctas} CTAs in one cluster`,
      `${c.threads_per_cta} threads per CTA`,
      `M=${c.m}`,
      `K=${c.k}`,
      `${blackwellCount(c.bursts_per_run)} bursts per run`,
    ].join(' · '),
  xLabel: 'Number of in-flight MMAs',
  yLabels: {
    throughput_flops_per_cycle: 'Throughput (FLOP/cycle)',
    latency_cycles: 'Latency of a burst (cycles)',
    flop_utilization_pct: 'FLOP Utilization (%)',
  },
  peak: (precision: string, flops: string) => `${precision} peak: ${flops} FLOP/cycle`,
  size: (n: number) => `N=${n}`,
  inFlight: (count: number) => `${count} in-flight ${count === 1 ? 'MMA' : 'MMAs'}`,
  drawn: (n: string, format: string, m: number) => `${n} · ${format} · M=${m}`,
  throughputValue: (flops: string) => `${flops} FLOP/cycle`,
  cyclesValue: (cycles: string) => `${cycles} cycles`,
  cyclesPerMma: 'Cycles per MMA',
  measured: 'Configurations measured here',
  instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
  csvNote: (title: string) => `Blackwell ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function MmaInFlightContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [precision, setPrecision] = useState<InFlightPrecision>(IN_FLIGHT_DEFAULT.precision);
  const [mode, setMode] = useState<InFlightMode>(IN_FLIGHT_DEFAULT.mode);
  const [metric, setMetric] = useState<InFlightMetric>(IN_FLIGHT_DEFAULT.metric);
  const selection = useMemo(() => ({ precision, mode, metric }), [precision, mode, metric]);
  const chartId = inFlightChartId(precision, mode);

  const series = useMemo<Trn3Series[]>(
    () =>
      inFlightSeries(MMA_IN_FLIGHT_RESULT, selection).map((entry, slot) => ({
        key: entry.key,
        label: t.size(entry.n),
        // A colour follows its N: the series come in the same order on every chart.
        color: trainium3SeriesColor(slot, theme),
        points: entry.points,
      })),
    [selection, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(() => {
    const reference = inFlightReference(MMA_IN_FLIGHT_RESULT, selection);
    if (!reference) return [];
    return [
      {
        key: reference.key,
        value: reference.value,
        label: t.peak(t.precisions[precision], blackwellCount(reference.peak)),
        // The lines come closest to the peak at the right, so its label sits at the left.
        labelAnchor: 'start',
      },
    ];
  }, [selection, precision, t]);

  const yAxis = useMemo(() => inFlightYAxis(MMA_IN_FLIGHT_RESULT, selection), [selection]);
  const ticks = useMemo(() => inFlightTicks(MMA_IN_FLIGHT_RESULT, chartId), [chartId]);
  const title = t.title(t.titles[metric], t.precisions[precision], t.modes[mode]);
  const subtitle = useMemo(
    () => t.subtitle(inFlightConfiguration(MMA_IN_FLIGHT_RESULT, chartId)),
    [chartId, t],
  );

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, n, measured } = point as InFlightPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    const values: Record<InFlightMetric, string> = {
      throughput_flops_per_cycle: t.throughputValue(
        blackwellCount(number('throughput_flops_per_cycle')),
      ),
      latency_cycles: t.cyclesValue(number('latency_cycles').toFixed(1)),
      flop_utilization_pct: blackwellPercent(number('flop_utilization_pct')),
    };
    // The value on the Y-axis first: a point under another one is listed with its first value.
    const order = [metric, ...IN_FLIGHT_METRICS.filter((other) => other !== metric)];
    return {
      title: t.inFlight(point.x),
      subtitle: t.drawn(t.size(n), String(row.format), number('m')),
      metrics: [
        ...order.map((key) => ({ label: t.metrics[key], value: values[key] })),
        { label: t.cyclesPerMma, value: number('cycles_per_mma').toFixed(1) },
        { label: t.measured, value: blackwellCount(measured) },
      ],
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="blackwell"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id={`${CHART}-precision`}
              label={t.precision}
              tooltip={t.precisionTooltip}
              value={precision}
              options={IN_FLIGHT_PRECISIONS.map((value) => ({
                value,
                label: t.precisions[value],
              }))}
              onChange={setPrecision}
              test={TEST}
              control="precision"
            />
            <Trn3Select
              id={`${CHART}-mode`}
              label={t.mode}
              tooltip={t.modeTooltip}
              value={mode}
              options={IN_FLIGHT_MODES.map((value) => ({ value, label: t.modes[value] }))}
              onChange={setMode}
              test={TEST}
              control="mma_mode"
            />
            <Trn3Select
              id={`${CHART}-metric`}
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={IN_FLIGHT_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
          </>
        }
      />

      <Trn3LineChart
        // The axes change with every control, so the zoom and the hidden series start over.
        key={`${chartId}-${metric}`}
        chartId={CHART}
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'linear', tickValues: ticks, tickFormat: String }}
        y={{
          label: t.yLabels[metric],
          scale: 'linear',
          ...yAxis,
          tickFormat: metric === 'throughput_flops_per_cycle' ? blackwellCount : undefined,
        }}
        curve="linear"
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...inFlightCsvTable(MMA_IN_FLIGHT_RESULT, chartId),
          notes: [
            t.csvNote(title),
            ...MMA_IN_FLIGHT_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={MMA_IN_FLIGHT_RESULT} set="blackwell" />}
      />
    </div>
  );
}
