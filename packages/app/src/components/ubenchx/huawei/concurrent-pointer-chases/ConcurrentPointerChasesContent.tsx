'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { generateVendorColors } from '@/lib/charts/dynamic-colors';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Number } from '../../trainium3/dataset';
import { Trn3Footer } from '../../trainium3/Trn3Footer';
import {
  Trn3LineChart,
  useTrainium3Theme,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { Trn3Select } from '../../trainium3/Trn3Select';
import {
  CONCURRENT_POINTER_CHASES_PROVENANCE,
  CONCURRENT_POINTER_CHASES_RESULT,
  POINTER_CHASE_VECTOR_CORES,
} from './result';
import {
  POINTER_CHASE_METRICS,
  pointerChaseAxis,
  pointerChaseCsvTable,
  pointerChaseSeries,
  type PointerChaseMetric,
} from './view-model';

const TEST = 'concurrent-pointer-chases';
const ID = 'huawei-concurrent-pointer-chases';

/** The accelerator's key in the dashboard's hardware registry, which gives its colour. */
const HARDWARE = 'ascend950pr';
const TIME: PointerChaseMetric = 'whole_launch_ns_per_step';

/**
 * The y axis of each metric. Whole-launch time lies between 133 and 391 ns per step, so its axis
 * starts at 125 as the article's figure does; throughput starts at zero.
 */
const Y_AXIS: Record<PointerChaseMetric, { domain?: [number, number]; ticks?: number[] }> = {
  whole_launch_ns_per_step: { domain: [125, 400], ticks: [150, 200, 250, 300, 350, 400] },
  aggregate_mloads_per_s: {},
};

const EN = {
  aria: 'Ascend 950PR concurrent pointer chases chart: whole-launch time and aggregate throughput by launched blocks',
  metric: 'Y-axis',
  metricTooltip:
    'Whole-launch time is the time for the whole launch to complete, per pointer-chase step. Aggregate throughput is the launched blocks divided by that time, in million loads per second.',
  metrics: {
    whole_launch_ns_per_step: 'Whole-launch time (ns/step)',
    aggregate_mloads_per_s: 'Aggregate throughput (M loads/s)',
  },
  titles: {
    whole_launch_ns_per_step: 'Concurrent pointer chases: whole-launch completion',
    aggregate_mloads_per_s: 'Concurrent pointer chases: aggregate throughput',
  },
  subtitle: 'Ascend 950PR · Vector cores · 16 KiB of integer payload read per launch',
  /** The end of the caption, by the provenance the data file states. */
  provenanceTag: {
    measured: undefined,
    transcribed: undefined,
    digitized: 'digitized from the article’s figure',
  },
  series: 'Ascend 950PR',
  xLabel: 'Launched blocks',
  yLabels: {
    whole_launch_ns_per_step: 'Whole-launch time (ns per step)',
    aggregate_mloads_per_s: 'Aggregate throughput (million loads/s)',
  },
  vectorCores: (cores: number) => `${cores} Vector cores`,
  blocks: (count: number) => `${count} launched ${count === 1 ? 'block' : 'blocks'}`,
  time: 'Whole-launch time',
  timeValue: (value: string) => `${value} ns/step`,
  throughput: 'Aggregate throughput',
  throughputValue: (value: string) => `${value} M loads/s`,
  /** How the values were obtained, by the provenance the data file states. */
  provenance: {
    measured: () => undefined,
    transcribed: () => 'As printed in the published figure.',
    digitized: (precision: string) =>
      `Time is read from the marks of the published figure, not a raw measurement: good to about ${precision} ns per step. Throughput is computed from it.`,
  },
  instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
  csvNote: (title: string) => `Ascend 950PR ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function ConcurrentPointerChasesContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<PointerChaseMetric>(TIME);

  const model = useMemo(
    () => pointerChaseSeries(CONCURRENT_POINTER_CHASES_RESULT, metric),
    [metric],
  );
  const axis = useMemo(() => pointerChaseAxis(CONCURRENT_POINTER_CHASES_RESULT), []);
  const color = useMemo(() => generateVendorColors([HARDWARE], theme)[HARDWARE], [theme]);

  const series = useMemo<Trn3Series[]>(
    () => model.map((entry) => ({ key: entry.key, label: t.series, color, points: entry.points })),
    [model, color, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () => [
      {
        key: 'vector_cores',
        value: POINTER_CHASE_VECTOR_CORES,
        label: t.vectorCores(POINTER_CHASE_VECTOR_CORES),
        axis: 'x',
      },
    ],
    [t],
  );

  const precision = CONCURRENT_POINTER_CHASES_PROVENANCE.precision[TIME];
  const provenanceNote = t.provenance[CONCURRENT_POINTER_CHASES_PROVENANCE.kind](
    precision === undefined ? '' : precision.toFixed(1),
  );

  const provenanceTag: string | undefined =
    t.provenanceTag[CONCURRENT_POINTER_CHASES_PROVENANCE.kind];
  const subtitle = provenanceTag ? `${t.subtitle} · ${provenanceTag}` : t.subtitle;

  const tooltip = (point: Trn3Point): Trn3TooltipContent => ({
    title: t.blocks(point.x),
    subtitle: t.series,
    metrics: [
      { label: t.time, value: t.timeValue(trainium3Number(point.row, TIME)!.toFixed(1)) },
      {
        label: t.throughput,
        value: t.throughputValue(trainium3Number(point.row, 'aggregate_mloads_per_s')!.toFixed(1)),
      },
    ],
    summary: provenanceNote,
  });

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="huawei"
        current={TEST}
        chartControls={
          <Trn3Select
            id={`${ID}-metric`}
            label={t.metric}
            tooltip={t.metricTooltip}
            value={metric}
            options={POINTER_CHASE_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
            onChange={setMetric}
            test={TEST}
            control="metric"
          />
        }
      />

      <Trn3LineChart
        key={metric}
        chartId={ID}
        test={TEST}
        series={series}
        legend={false}
        curve="linear"
        x={{
          label: t.xLabel,
          scale: 'linear',
          domain: axis.domain,
          tickValues: axis.ticks,
          tickFormat: String,
        }}
        y={{
          label: t.yLabels[metric],
          scale: 'linear',
          domain: Y_AXIS[metric].domain,
          tickValues: Y_AXIS[metric].ticks,
        }}
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...pointerChaseCsvTable(CONCURRENT_POINTER_CHASES_RESULT),
          notes: [
            t.csvNote(t.titles[metric]),
            ...(provenanceNote ? [provenanceNote] : []),
            ...CONCURRENT_POINTER_CHASES_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.titles[metric]}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={CONCURRENT_POINTER_CHASES_RESULT} set="huawei" />}
      />
    </div>
  );
}
