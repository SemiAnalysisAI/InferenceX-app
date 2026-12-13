'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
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
  BLACKWELL_BYTES_TICK_SPACING,
  blackwellCount,
  blackwellPercent,
  blackwellPowerOfTwoTicks,
  blackwellTbps,
} from '../units';
import { ASYNC_COPY_RESULT } from './result';
import {
  ASYNC_COPY_CONFIGS,
  ASYNC_COPY_GROUPINGS,
  ASYNC_COPY_METRICS,
  asyncCopyChart,
  asyncCopyControls,
  asyncCopyCsvTable,
  asyncCopyDimension,
  asyncCopyReference,
  asyncCopySeries,
  type AsyncCopyConfig,
  type AsyncCopyGrouping,
  type AsyncCopyMetric,
  type AsyncCopyPoint,
} from './view-model';

const TEST = 'async-copy';

/**
 * A palette slot per value of each thing a series can stand for, so a load size, a stage count
 * or a warp count keeps its colour whatever else is selected.
 */
const SLOTS: Record<string, Record<number, number>> = {
  load_bytes: { 4: 0, 8: 1, 16: 2 },
  stages: { 4: 0, 8: 1, 12: 2, 16: 3 },
  load_warps: { 2: 0, 4: 1, 8: 2 },
};

const EN = {
  aria: 'Blackwell async copy (LDGSTS) chart: throughput and latency by bytes in flight per SM',
  metric: 'Y-axis',
  metricTooltip:
    'Throughput is the HBM read rate of the whole GPU in TB/s. Memory bandwidth utilization (MBU) is that rate as a percentage of the 8 TB/s of B200 HBM. Latency is the round trip of one load, from issuing it to its data being in shared memory.',
  metrics: {
    throughput_tbps: 'Throughput (TB/s)',
    mbu_pct: 'Memory bandwidth utilization (MBU)',
    latency_ns: 'Latency (ns)',
  },
  config: 'Kernel config',
  configTooltip:
    'The two throughput sweeps. MHA covers the range of the FlashInfer MHA kernels: 1 to 4 CTAs per SM, 1, 2 or 4 pipeline stages, 2 to 8 load warps and 4, 8 or 16 B per load. MLA covers the range around the FlashInfer MLA kernel: 1 CTA per SM, 16 B loads, 4 to 16 stages and 2 to 8 load warps.',
  configs: { mha: 'MHA', mla: 'MLA' },
  grouping: 'Group by',
  groupingTooltip:
    'The MLA sweep varies pipeline stages and load warps. A line joins the configurations with the same number of one of them.',
  groupings: { stages: 'Pipeline stages', load_warps: 'Load warps' },
  titles: {
    'mha-throughput': 'Async copy (LDGSTS) throughput by load size, MHA kernel configurations',
    'mla-throughput': 'Async copy (LDGSTS) throughput, MLA kernel configurations',
    latency: 'Async copy (LDGSTS) latency of one load',
  },
  mbuTitles: {
    'mha-throughput':
      'Async copy (LDGSTS) memory bandwidth utilization by load size, MHA kernel configurations',
    'mla-throughput': 'Async copy (LDGSTS) memory bandwidth utilization, MLA kernel configurations',
  },
  subtitles: {
    'mha-throughput':
      'NVIDIA B200, all 148 SMs · HBM to shared memory · best configuration at each bytes in flight',
    'mla-throughput': 'NVIDIA B200, all 148 SMs · HBM to shared memory · 1 CTA per SM, 16 B loads',
    latency:
      'NVIDIA B200, all 148 SMs · one load per thread, no pipeline · best configuration at each bytes in flight',
  },
  xLabel: 'Bytes in flight per SM',
  yLabels: {
    throughput_tbps: 'Throughput (TB/s)',
    mbu_pct: 'Memory bandwidth utilization (MBU, %)',
    latency_ns: 'Latency of one load (ns)',
  },
  sections: { load_bytes: 'Load size', stages: 'Pipeline stages', load_warps: 'Load warps' },
  labels: {
    load_bytes: (value: number) => `${value} B`,
    stages: (value: number) => `${value} stages`,
    load_warps: (value: number) => `${value} warps`,
  },
  latencySeries: 'LDGSTS',
  hbmReference: 'B200 HBM: 8 TB/s',
  mbuReference: '100% MBU: 8 TB/s',
  inFlight: (size: string) => `${size} in flight per SM`,
  configuration: (ctas: number, stages: number | null, warps: number, bytes: number) =>
    [
      `${ctas} ${ctas === 1 ? 'CTA' : 'CTAs'} per SM`,
      ...(stages === null ? [] : [`${stages} ${stages === 1 ? 'stage' : 'stages'}`]),
      `${warps} ${warps === 1 ? 'warp' : 'warps'}`,
      `${bytes} B loads`,
    ].join(' · '),
  throughput: 'Throughput',
  mbu: 'MBU (of 8 TB/s)',
  rate: 'LDGSTS per cycle (warp level)',
  measured: 'Configurations measured here',
  latency: 'Latency (median)',
  latencyValue: (ns: string, cycles: string) => `${ns} ns (${cycles} cycles)`,
  spread: 'Fastest to slowest thread',
  spreadValue: (min: string, max: string) => `${min} to ${max} cycles`,
  mlaKernel: 'The configuration of the FlashInfer MLA kernel: 2 load warps and 12 stages.',
  instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
  csvNote: (title: string) => `Blackwell async copy (LDGSTS): ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function AsyncCopyContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<AsyncCopyMetric>('throughput_tbps');
  const [config, setConfig] = useState<AsyncCopyConfig>('mha');
  const [grouping, setGrouping] = useState<AsyncCopyGrouping>('stages');
  const selection = useMemo(() => ({ metric, config, grouping }), [metric, config, grouping]);
  const chart = asyncCopyChart(selection);
  const controls = asyncCopyControls(selection);
  const dimension = asyncCopyDimension(selection);
  const title = metric === 'mbu_pct' && chart !== 'latency' ? t.mbuTitles[chart] : t.titles[chart];

  const model = useMemo(() => asyncCopySeries(ASYNC_COPY_RESULT, selection), [selection]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => {
        const { dimension: stands, value } = entry;
        const named = stands !== null && value !== null;
        return {
          key: entry.key,
          label: named ? t.labels[stands](value) : t.latencySeries,
          section: named ? t.sections[stands] : undefined,
          color: trainium3SeriesColor(named ? SLOTS[stands][value] : 0, theme),
          points: entry.points,
        };
      }),
    [model, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(() => {
    const reference = asyncCopyReference(ASYNC_COPY_RESULT, selection);
    if (!reference) return [];
    return [
      {
        ...reference,
        label: metric === 'mbu_pct' ? t.mbuReference : t.hbmReference,
        labelAnchor: 'start',
      },
    ];
  }, [selection, metric, t]);

  const ticks = useMemo(() => {
    const sizes = model.flatMap((entry) => entry.points.map((point) => point.x));
    return blackwellPowerOfTwoTicks(Math.min(...sizes), Math.max(...sizes));
  }, [model]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, configurations, flagged } = point as AsyncCopyPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    const subtitle = t.configuration(
      number('ctas_per_sm'),
      chart === 'latency' ? null : number('stages'),
      number('load_warps'),
      number('load_bytes'),
    );
    const measured = { label: t.measured, value: blackwellCount(configurations) };
    return {
      title: t.inFlight(formatBytes(point.x)),
      subtitle,
      metrics:
        chart === 'latency'
          ? [
              {
                label: t.latency,
                value: t.latencyValue(
                  number('latency_ns').toFixed(0),
                  blackwellCount(number('latency_cycles')),
                ),
              },
              {
                label: t.spread,
                value: t.spreadValue(
                  blackwellCount(number('latency_min_cycles')),
                  blackwellCount(number('latency_max_cycles')),
                ),
              },
              measured,
            ]
          : [
              { label: t.throughput, value: `${blackwellTbps(number('throughput_tbps'))} TB/s` },
              { label: t.mbu, value: blackwellPercent(number('mbu_pct')) },
              { label: t.rate, value: number('ldgsts_warp_instructions_per_cycle').toFixed(2) },
              ...(dimension === 'load_bytes' ? [measured] : []),
            ],
      summary: flagged ? t.mlaKernel : undefined,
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
              id="blackwell-async-copy-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={ASYNC_COPY_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            {controls.config && (
              <Trn3Select
                id="blackwell-async-copy-config"
                label={t.config}
                tooltip={t.configTooltip}
                value={config}
                options={ASYNC_COPY_CONFIGS.map((value) => ({ value, label: t.configs[value] }))}
                onChange={setConfig}
                test={TEST}
                control="kernel_config"
              />
            )}
            {controls.grouping && (
              <Trn3Select
                id="blackwell-async-copy-grouping"
                label={t.grouping}
                tooltip={t.groupingTooltip}
                value={grouping}
                options={ASYNC_COPY_GROUPINGS.map((value) => ({
                  value,
                  label: t.groupings[value],
                }))}
                onChange={setGrouping}
                test={TEST}
                control="group_by"
              />
            )}
          </>
        }
      />

      <Trn3LineChart
        key={`${chart}-${metric}-${dimension}`}
        chartId="blackwell-async-copy"
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          scale: 'log',
          tickValues: ticks,
          minTickSpacing: BLACKWELL_BYTES_TICK_SPACING,
          tickFormat: formatBytes,
        }}
        y={{ label: t.yLabels[metric], scale: 'linear' }}
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...asyncCopyCsvTable(ASYNC_COPY_RESULT, selection),
          notes: [
            t.csvNote(title),
            ...ASYNC_COPY_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{t.subtitles[chart]}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={ASYNC_COPY_RESULT} set="blackwell" />}
      />
    </div>
  );
}
