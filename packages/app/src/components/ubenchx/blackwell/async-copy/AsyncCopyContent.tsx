'use client';

import { useMemo, useState } from 'react';

import { useLocale } from '@/lib/i18n/use-locale';

import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../../trainium3/dataset';
import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { Trn3Select } from '../../trainium3/Trn3Select';
import { BytesInFlightView } from '../BytesInFlightView';
import type { BlackwellLoadMetric } from '../load';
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
  asyncCopyControls,
  asyncCopyCsvTable,
  asyncCopyDimension,
  asyncCopySeries,
  type AsyncCopyConfig,
  type AsyncCopyGrouping,
  type AsyncCopyPoint,
} from './view-model';

const TEST = 'async-copy';
const CHART = 'blackwell-async-copy';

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
  sections: { load_bytes: 'Load size', stages: 'Pipeline stages', load_warps: 'Load warps' },
  labels: {
    load_bytes: (value: number) => `${value} B`,
    stages: (value: number) => `${value} stages`,
    load_warps: (value: number) => `${value} warps`,
  },
  latencySeries: 'LDGSTS',
  configuration: (ctas: number, stages: number | null, warps: number, bytes: number) =>
    [
      `${ctas} ${ctas === 1 ? 'CTA' : 'CTAs'} per SM`,
      ...(stages === null ? [] : [`${stages} ${stages === 1 ? 'stage' : 'stages'}`]),
      `${warps} ${warps === 1 ? 'warp' : 'warps'}`,
      `${bytes} B loads`,
    ].join(' · '),
  rate: 'LDGSTS per cycle (warp level)',
  spread: 'Fastest to slowest thread',
  mlaKernel: 'The configuration of the FlashInfer MLA kernel: 2 load warps and 12 stages.',
  csvNote: (title: string) => `Blackwell async copy (LDGSTS): ${title}`,
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
const STRINGS = { en: EN, zh: EN } as const;

export function AsyncCopyContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const shared = BLACKWELL_LOAD_STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<BlackwellLoadMetric>('throughput_tbps');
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

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const { row, configurations, flagged } = point as AsyncCopyPoint;
    const number = (column: string) => trainium3Number(row, column)!;
    const measured = { label: shared.measured, value: blackwellCount(configurations) };
    return {
      title: shared.inFlight(formatBytes(point.x)),
      subtitle: t.configuration(
        number('ctas_per_sm'),
        chart === 'latency' ? null : number('stages'),
        number('load_warps'),
        number('load_bytes'),
      ),
      metrics:
        chart === 'latency'
          ? [
              blackwellLatencyLine(row, shared),
              blackwellSpreadLine(row, t.spread, shared),
              measured,
            ]
          : [
              ...blackwellThroughputLines(row, shared),
              { label: t.rate, value: number('ldgsts_warp_instructions_per_cycle').toFixed(2) },
              ...(dimension === 'load_bytes' ? [measured] : []),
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
      metric={{
        value: metric,
        options: blackwellLoadMetricOptions(shared),
        tooltip: shared.metricTooltip,
        onChange: setMetric,
      }}
      controls={
        <>
          {controls.config && (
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
          )}
          {controls.grouping && (
            <Trn3Select
              id={`${CHART}-grouping`}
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
      chartKey={`${chart}-${metric}-${dimension}`}
      title={title}
      subtitle={t.subtitles[chart]}
      yLabel={shared.yLabels[metric]}
      series={series}
      references={blackwellLoadReferenceLines(ASYNC_COPY_RESULT, chart, metric, shared)}
      tooltip={tooltip}
      csv={() => asyncCopyCsvTable(ASYNC_COPY_RESULT, selection)}
      csvNote={t.csvNote(title)}
    />
  );
}
