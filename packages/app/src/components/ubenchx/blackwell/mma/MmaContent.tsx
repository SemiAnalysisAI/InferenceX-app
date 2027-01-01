'use client';

import { useMemo } from 'react';

import { useChartChoice, useChartChoices } from '@/hooks/useChartChoice';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { Trn3MultiSelect } from '../../trainium3/Trn3MultiSelect';
import { Trn3Select } from '../../trainium3/Trn3Select';
import { blackwellCount, blackwellPercent } from '../units';
import { MMA_RESULT } from './result';
import {
  MMA_DEFAULT_SELECTION,
  MMA_LAYOUTS,
  MMA_METRICS,
  MMA_MODES,
  MMA_SIZES,
  MMA_PRECISIONS,
  mmaCombinations,
  mmaCsvTable,
  mmaDrawnSizes,
  mmaNValues,
  mmaPeaks,
  mmaPreferredSizes,
  mmaSeries,
  mmaSizes,
  mmaStyleRanks,
  type MmaCombination,
  type MmaMetric,
  type MmaPrecision,
} from './view-model';

const TEST = 'mma';
const CHART = 'blackwell-mma';

/** A palette slot per precision: a precision keeps its colour in every combination. */
const PRECISION_SLOT = Object.fromEntries(
  MMA_PRECISIONS.map((precision, index) => [precision, index]),
) as Record<MmaPrecision, number>;

/**
 * The MX block-scaled formats run at the rate of their dense counterparts (MXF8 on E4M3 and S8,
 * MXF4 on F4), so their points are rings: the dense format's dot shows inside.
 */
const RINGED: ReadonlySet<MmaPrecision> = new Set(['MXF8', 'MXF4']);

/**
 * The line style of a combination, by its place among the combinations drawn (mmaStyleRanks): the
 * first is solid, so one combination alone is never dashed, and the others follow as in the
 * article's figures, which tell AB layouts and M sizes apart by line style.
 */
const DASHES = [
  undefined,
  '7 4',
  '2 3',
  '10 3 2 3',
  '14 4',
  '6 3 2 3 2 3',
  '4 7',
  '16 3 2 3 2 3',
] as const;

/** The whole range of the utilization axis and its ticks, as the repository's figure has them. */
const UTILIZATION_DOMAIN = [0, 105] as const;
const UTILIZATION_TICKS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

interface Configuration {
  threads_per_cta: number;
  bursts_per_run: number;
  pipeline_depths: Record<MmaPrecision, number>;
  latency_samples: number;
}

const CONFIGURATION = MMA_RESULT.extras!.configuration as Configuration;
const DEPTHS = Object.values(CONFIGURATION.pipeline_depths);

const EN = {
  aria: 'Blackwell tensor core MMA chart: throughput, FLOP utilization and latency of tcgen05.mma by N',
  metric: 'Y-axis',
  metricTooltip:
    'Throughput is the FLOPs per SM clock cycle of a long burst of pipelined MMAs. FLOP Utilization is that throughput as a percentage of the hardware peak of the precision and MMA mode: 512 × K FLOP/cycle for 1SM and 1,024 × K for 2SM. Latency is the round trip of one MMA issued alone, from issuing it to its completion.',
  metrics: {
    throughput_flops_per_cycle: 'Throughput (FLOP/cycle)',
    flop_utilization_pct: 'FLOP Utilization (%)',
    latency_cycles: 'Latency (cycles)',
  },
  mode: 'MMA Mode',
  modeTooltip:
    '1SM is an MMA on the tensor core of one SM (cta_group::1). 2SM is one MMA spread over the tensor cores of the two SMs of a cluster (cta_group::2).',
  layout: 'AB Layout',
  layoutTooltip:
    'Where the MMA reads its operands. SS reads A and B from shared memory. TS reads A from tensor memory (TMEM) and B from shared memory.',
  size: 'M Size',
  sizeTooltip:
    'The rows of A and of the result, in total over the SMs of the MMA: a 2SM MMA with M = 256 has 128 rows per SM. M = 64 uses half of the tensor core of one SM, and was measured for BF16, E4M3, S8 and F4.',
  sizeHint: 'M = 64 was measured for 1SM only, M = 256 for 2SM only.',
  xLabel: 'N',
  titles: {
    throughput_flops_per_cycle: 'Tensor core MMA throughput by N',
    flop_utilization_pct: 'Tensor core MMA FLOP utilization by N',
    latency_cycles: 'Tensor core MMA latency by N',
  },
  cluster: (threads: number) => `Single cluster, 1 CTA per SM · ${threads} threads per CTA`,
  bursts: (count: string, shortest: string, longest: string) =>
    `${count} bursts of ${shortest} to ${longest} pipelined MMAs`,
  samples: (count: number) => `one MMA at a time, median of ${count} samples`,
  combination: ({ mode, layout, size }: MmaCombination) => `${mode} · ${layout} · M=${size}`,
  peakReference: 'Peak',
  peakValue: (value: string) => `Peak ${value}`,
  point: (precision: string, n: number) => `${precision} · N = ${n}`,
  configuration: (combination: string, k: number) => `${combination} · K = ${k}`,
  throughput: 'Throughput',
  throughputValue: (value: string) => `${value} FLOP/cycle`,
  utilization: 'FLOP utilization',
  latency: 'Latency of one MMA',
  latencyValue: (value: string) => `${value} cycles`,
  peak: 'Hardware peak',
  depth: 'Pipeline depth of the throughput burst',
  depthValue: (value: string) => `${value} MMAs`,
  cyclesPerMma: 'Cycles per MMA in the burst',
  keyRing: 'Ring: MX block-scaled format',
  csvNote: (title: string) => `Blackwell tensor core MMA: ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

/** What the ring means, under the legend's entries. */
function RingKey({ label }: { label: string }) {
  return (
    <div
      className="mt-2 flex items-center gap-2 text-3xs leading-tight text-muted-foreground"
      data-testid={`${CHART}-key`}
    >
      <svg width="24" height="14" viewBox="0 0 24 14" className="shrink-0" aria-hidden="true">
        <circle cx="12" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function MmaContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useChartChoice('u_metric', MMA_METRICS);
  const [modes, setModes] = useChartChoices('u_modes', MMA_MODES, MMA_DEFAULT_SELECTION.modes);
  const [layouts, setLayouts] = useChartChoices(
    'u_layouts',
    MMA_LAYOUTS,
    MMA_DEFAULT_SELECTION.layouts,
  );
  const [preferredSizes, setPreferredSizes] = useChartChoices(
    'u_sizes',
    MMA_SIZES,
    MMA_DEFAULT_SELECTION.sizes,
  );
  const selection = useMemo(
    () => ({ modes, layouts, sizes: preferredSizes }),
    [modes, layouts, preferredSizes],
  );
  const offeredSizes = mmaSizes(MMA_RESULT, modes);
  const sizes = mmaDrawnSizes(MMA_RESULT, modes, preferredSizes);
  const nValues = useMemo(() => mmaNValues(MMA_RESULT), []);
  const title = t.titles[metric];

  const series = useMemo<Trn3Series[]>(() => {
    const places = mmaStyleRanks(mmaCombinations(MMA_RESULT, selection));
    return mmaSeries(MMA_RESULT, metric, selection).map((entry) => ({
      key: entry.key,
      label: entry.precision,
      section: t.combination(entry.combination),
      color: trainium3SeriesColor(PRECISION_SLOT[entry.precision], theme),
      dash: DASHES[places.get(entry.combination.key)!],
      marker: RINGED.has(entry.precision) ? 'open' : undefined,
      points: entry.points,
    }));
  }, [metric, selection, theme, t]);

  // The labels sit at the left, as in the article's figure: at the right every line ends on its
  // peak, and the x axis leaves room before the first N.
  const references = useMemo<Trn3ReferenceLine[]>(() => {
    if (metric === 'flop_utilization_pct') {
      return [{ key: 'peak', value: 100, label: t.peakReference, labelAnchor: 'start' }];
    }
    if (metric === 'latency_cycles') return [];
    return mmaPeaks(mmaSeries(MMA_RESULT, metric, selection)).map((peak) => ({
      key: `peak-${peak.value}`,
      value: peak.value,
      label: t.peakValue(blackwellCount(peak.value)),
      labelAnchor: 'start',
      series: peak.series,
    }));
  }, [metric, selection, t]);

  const tooltip = ({ row }: Trn3Point, owner: Trn3Series): Trn3TooltipContent => {
    const number = (column: string) => trainium3Number(row, column)!;
    const measures: Record<MmaMetric, { label: string; value: string }> = {
      throughput_flops_per_cycle: {
        label: t.throughput,
        value: t.throughputValue(blackwellCount(number('throughput_flops_per_cycle'))),
      },
      flop_utilization_pct: {
        label: t.utilization,
        value: blackwellPercent(number('flop_utilization_pct')),
      },
      latency_cycles: {
        label: t.latency,
        value: t.latencyValue(blackwellCount(number('latency_cycles'))),
      },
    };
    return {
      title: t.point(owner.label, number('n')),
      subtitle: t.configuration(owner.section!, number('k')),
      // The drawn measure first: a point under another is listed by its first value alone.
      metrics: [
        measures[metric],
        ...MMA_METRICS.filter((other) => other !== metric).map((other) => measures[other]),
        {
          label: t.peak,
          value: t.throughputValue(blackwellCount(number('peak_flops_per_cycle'))),
        },
        { label: t.depth, value: t.depthValue(blackwellCount(number('pipeline_depth'))) },
        { label: t.cyclesPerMma, value: number('cycles_per_mma').toFixed(2) },
      ],
    };
  };

  const cluster = t.cluster(CONFIGURATION.threads_per_cta);
  const subtitle =
    metric === 'latency_cycles'
      ? `${cluster} · ${t.samples(CONFIGURATION.latency_samples)}`
      : `${cluster} · ${t.bursts(
          blackwellCount(CONFIGURATION.bursts_per_run),
          blackwellCount(Math.min(...DEPTHS)),
          blackwellCount(Math.max(...DEPTHS)),
        )}`;

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="blackwell"
        current={TEST}
        chartSummary={[
          t.metrics[metric],
          modes.join(', '),
          layouts.join(', '),
          `M ${sizes.join(', ')}`,
        ]}
        chartControls={
          <>
            <Trn3Select
              id={`${CHART}-metric`}
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={MMA_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            <Trn3MultiSelect
              id={`${CHART}-mode`}
              label={t.mode}
              tooltip={t.modeTooltip}
              values={modes}
              options={MMA_MODES.map((value) => ({ value, label: value }))}
              onChange={setModes}
              test={TEST}
              control="mma_mode"
            />
            <Trn3MultiSelect
              id={`${CHART}-layout`}
              label={t.layout}
              tooltip={t.layoutTooltip}
              values={layouts}
              options={MMA_LAYOUTS.map((value) => ({ value, label: value }))}
              onChange={setLayouts}
              test={TEST}
              control="ab_layout"
            />
            <Trn3MultiSelect
              id={`${CHART}-size`}
              label={t.size}
              tooltip={t.sizeTooltip}
              values={sizes}
              options={offeredSizes.map((value) => ({ value, label: value }))}
              onChange={(chosen) =>
                setPreferredSizes(mmaPreferredSizes(MMA_RESULT, modes, preferredSizes, chosen))
              }
              hint={t.sizeHint}
              test={TEST}
              control="m_size"
            />
          </>
        }
      />

      <Trn3LineChart
        // Another Y-axis is another range: the zoom starts over.
        key={metric}
        chartId={CHART}
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          // The measured N values at even steps, as the repository's figures space them.
          scale: 'linear',
          domain: [-0.75, nValues.length - 0.75],
          tickValues: nValues.map((_, index) => index),
          tickFormat: (place) => String(nValues[place] ?? ''),
        }}
        y={
          metric === 'flop_utilization_pct'
            ? {
                label: t.metrics[metric],
                scale: 'linear',
                domain: UTILIZATION_DOMAIN,
                tickValues: UTILIZATION_TICKS,
              }
            : {
                label: t.metrics[metric],
                scale: 'linear',
                // "5,000" beside "10,000": one form for every tick of the FLOP axis.
                tickFormat: blackwellCount,
              }
        }
        references={references}
        // Each point is its own configuration: straight segments, as in the repository's figures.
        curve="linear"
        tooltip={tooltip}
        // The key explains the rings, so it goes when no MX format is drawn (M = 64 alone).
        legendKey={
          series.some((entry) => entry.marker === 'open') ? (
            <RingKey label={t.keyRing} />
          ) : undefined
        }
        csv={() => ({
          ...mmaCsvTable(MMA_RESULT, selection),
          notes: [t.csvNote(title), ...MMA_RESULT.metadata.sources.map((source) => source.url)],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={MMA_RESULT} set="blackwell" />}
      />
    </div>
  );
}
