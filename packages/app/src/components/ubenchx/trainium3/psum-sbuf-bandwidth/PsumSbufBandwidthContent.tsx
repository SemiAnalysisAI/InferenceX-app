'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Chart, trainium3Number, type Trainium3Row } from '../dataset';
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
import { PSUM_SBUF_BANDWIDTH_RESULT } from './result';
import {
  PSUM_METRICS,
  psumCsvTable,
  psumReferences,
  psumSeries,
  type PsumChart,
  type PsumEngine,
  type PsumMetric,
} from './view-model';

const TEST = 'psum-sbuf-bandwidth';

const ALONE: PsumChart = 'each-engine-alone';
const BOTH: PsumChart = 'both-engines';
const COMBINED: PsumChart = 'both-engines-combined';

/**
 * An engine keeps one colour alone and with both engines running, and the two engines' sum is a
 * third entity. The slots are the blue, orange and purple of the upstream figures. The condition
 * is the line style: alone solid with filled markers, both engines at once dashed with open ones.
 */
const ENGINE_SLOT: Record<PsumEngine, number> = { vector: 0, scalar: 1, combined: 6 };
const BOTH_AT_ONCE_DASH = '6 4';

const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const count = (value: number) => value.toLocaleString('en-US');
const percent = (value: number, digits = 1) => `${value.toFixed(digits)}%`;
/** A small change with its sign; a value that rounds to zero carries none. */
const signedPercent = (value: number, digits: number) => {
  const text = value.toFixed(digits);
  if (Number(text) === 0) return `${(0).toFixed(digits)}%`;
  return `${value > 0 ? '+' : ''}${text}%`;
};

const STRINGS = {
  en: {
    aria: 'Trainium3 PSUM to SBUF bandwidth chart: VectorE and ScalarE tensor_copy in cycle units',
    metric: 'Y-axis',
    metricTooltip:
      'PSUM bytes read per cycle of the 1.2 GHz engine clock; memory bandwidth utilization (MBU), that rate as a percentage of the model ceiling (512 bytes per cycle for one engine, 1,024 for both); or the cycles one copy takes. Time per copy belongs to one engine, so the two engines’ sum is not drawn on that axis.',
    metrics: {
      bytes_per_cycle: 'Bytes per cycle',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
      copy_time_cycles: 'Cycles per copy',
    },
    titles: {
      bytes_per_cycle: 'PSUM to SBUF bandwidth by engine',
      mbu_pct: 'PSUM to SBUF memory bandwidth utilization (MBU) by engine',
      copy_time_cycles: 'PSUM to SBUF time per copy by engine',
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp32, 1 NeuronCore, LNC=1 · cycles of the 1.2 GHz engine clock · alone 2026-11-05, both engines at once 2026-11-06',
    xLabel: 'Copy message size (per engine)',
    yLabels: {
      bytes_per_cycle: 'PSUM bytes read per cycle',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
      copy_time_cycles: 'Cycles per copy',
    },
    engines: { scalar: 'ScalarE', vector: 'VectorE', combined: 'ScalarE + VectorE' },
    conditions: {
      'each-engine-alone': 'alone',
      'both-engines': 'both at once',
      'both-engines-combined': 'both at once',
    },
    legendSections: {
      'each-engine-alone': 'Each engine alone',
      'both-engines': 'Both engines at once',
      'both-engines-combined': 'Both engines at once',
    },
    references: {
      engine_ceiling: (ceiling: string) => `Model ceiling, one engine: ${ceiling} B/cycle`,
      both_engines_ceiling: (ceiling: string) => `Model ceiling, both engines: ${ceiling} B/cycle`,
    },
    mbuReference: '100% MBU: the model ceiling',
    perCopy: {
      'each-engine-alone': (size: string) => `${size} per copy`,
      'both-engines': (size: string) => `${size} per copy`,
      'both-engines-combined': (size: string) => `${size} per copy, per engine`,
    },
    rate: (value: string) => `${value} B/cycle`,
    cycles: (value: string) => `${value} cycles`,
    gbps: (value: string) => `${value} GB/s`,
    nanoseconds: (value: string) => `${value} ns`,
    rateLabel: 'PSUM bytes read per cycle',
    combinedRateLabel: 'Both engines, rates added',
    mbuOf: (ceiling: string) => `MBU (of ${ceiling} B/cycle)`,
    gbpsLabel: 'Equivalent at 1.2 GHz',
    copyTimeLabel: 'Per copy',
    overheadLabel: (ceiling: string) => `Above streaming at ${ceiling} B/cycle`,
    deviceTimeLabel: 'On-device time per copy',
    aloneLabel: 'Same engine alone',
    changeLabel: 'Change with both running',
    windowRateLabel: 'All bytes over the combined window',
    overlapLabel: 'Overlap of the two busy windows',
    summary: (fdim: string, partition: string, copies: string, traces: string, spread: string) =>
      `${fdim} fp32 per partition (${partition}) · burst of ${copies} copies · median of ${traces} profiled executions, spread ${spread}`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    csvNote:
      'Trainium3 PSUM to SBUF bandwidth: each engine alone, both engines at once, and their sum',
  },
  zh: {
    aria: 'Trainium3 PSUM 到 SBUF 带宽图表：VectorE 与 ScalarE 的 tensor_copy，以时钟周期为单位',
    metric: 'Y 轴',
    // zh pending: the English text in this block is a placeholder until the final translation pass.
    metricTooltip:
      'PSUM bytes read per cycle of the 1.2 GHz engine clock; memory bandwidth utilization (MBU), that rate as a percentage of the model ceiling (512 bytes per cycle for one engine, 1,024 for both); or the cycles one copy takes. Time per copy belongs to one engine, so the two engines’ sum is not drawn on that axis.',
    metrics: {
      bytes_per_cycle: '每周期字节数',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
      copy_time_cycles: '每次拷贝的周期数',
    },
    titles: {
      bytes_per_cycle: 'PSUM to SBUF bandwidth by engine',
      mbu_pct: 'PSUM to SBUF memory bandwidth utilization (MBU) by engine',
      copy_time_cycles: 'PSUM to SBUF time per copy by engine',
    },
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp32, 1 NeuronCore, LNC=1 · cycles of the 1.2 GHz engine clock · alone 2026-11-05, both engines at once 2026-11-06',
    xLabel: 'Copy message size (per engine)',
    yLabels: {
      bytes_per_cycle: '每周期读取的 PSUM 字节数',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
      copy_time_cycles: '每次拷贝的周期数',
    },
    engines: { scalar: 'ScalarE', vector: 'VectorE', combined: 'ScalarE + VectorE' },
    conditions: {
      'each-engine-alone': 'alone',
      'both-engines': 'both at once',
      'both-engines-combined': 'both at once',
    },
    legendSections: {
      'each-engine-alone': 'Each engine alone',
      'both-engines': 'Both engines at once',
      'both-engines-combined': 'Both engines at once',
    },
    references: {
      engine_ceiling: (ceiling: string) => `Model ceiling, one engine: ${ceiling} B/cycle`,
      both_engines_ceiling: (ceiling: string) => `Model ceiling, both engines: ${ceiling} B/cycle`,
    },
    mbuReference: '100% MBU: the model ceiling',
    perCopy: {
      'each-engine-alone': (size: string) => `每次拷贝 ${size}`,
      'both-engines': (size: string) => `每次拷贝 ${size}`,
      'both-engines-combined': (size: string) => `每个引擎每次拷贝 ${size}`,
    },
    rate: (value: string) => `${value} B/cycle`,
    cycles: (value: string) => `${value} 个周期`,
    gbps: (value: string) => `${value} GB/s`,
    nanoseconds: (value: string) => `${value} ns`,
    rateLabel: '每周期读取的 PSUM 字节数',
    combinedRateLabel: '两个引擎的速率之和',
    mbuOf: (ceiling: string) => `MBU (of ${ceiling} B/cycle)`,
    gbpsLabel: '按 1.2 GHz 折算',
    copyTimeLabel: '每次拷贝',
    overheadLabel: (ceiling: string) => `超出按 ${ceiling} B/cycle 传输所需的部分`,
    deviceTimeLabel: '设备端单次拷贝耗时',
    aloneLabel: '同一引擎单独运行',
    changeLabel: '两个引擎同时运行时的变化',
    windowRateLabel: '全部字节除以合并窗口时长',
    overlapLabel: '两个工作窗口的重叠比例',
    summary: (fdim: string, partition: string, copies: string, traces: string, spread: string) =>
      `每个 partition ${fdim} 个 fp32（${partition}）· 一次突发传输 ${copies} 次拷贝 · ${traces} 次被采样执行的中位数，波动 ${spread}`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    csvNote:
      'Trainium3 PSUM to SBUF bandwidth: each engine alone, both engines at once, and their sum',
  },
} as const;

export function PsumSbufBandwidthContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<PsumMetric>('bytes_per_cycle');

  const model = useMemo(() => psumSeries(PSUM_SBUF_BANDWIDTH_RESULT, metric), [metric]);
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.engines[entry.engine],
        section: t.legendSections[entry.chart],
        color: trainium3SeriesColor(ENGINE_SLOT[entry.engine], theme),
        dash: entry.chart === ALONE ? undefined : BOTH_AT_ONCE_DASH,
        marker: entry.chart === ALONE ? undefined : 'open',
        points: entry.points,
      })),
    [model, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      psumReferences(PSUM_SBUF_BANDWIDTH_RESULT, metric).map((reference) => ({
        key: reference.key,
        value: reference.value,
        label:
          reference.key === 'engine_ceiling' || reference.key === 'both_engines_ceiling'
            ? t.references[reference.key](count(reference.value))
            : t.mbuReference,
        // The series reach their ceilings at the right, so the labels sit at the left.
        labelAnchor: 'start',
        series: reference.series,
      })),
    [metric, t],
  );

  // One x tick per measured size. On a phone the labels of neighbouring sizes run into each
  // other, so every second size is labelled, counted from the largest so the sweep's end keeps its
  // label.
  const phone = useIsMobileViewport();
  const sizeTicks = useMemo(() => {
    const sizes = [...new Set(model.flatMap((entry) => entry.points.map((point) => point.x)))];
    sizes.sort((a, b) => a - b);
    return phone ? sizes.filter((_, index) => (sizes.length - 1 - index) % 2 === 0) : sizes;
  }, [model, phone]);

  const summary = (row: Trainium3Row) =>
    t.summary(
      count(trainium3Number(row, 'fdim')!),
      formatBytes(trainium3Number(row, 'partition_bytes')!),
      count(trainium3Number(row, 'copies')!),
      count(trainium3Number(row, 'traces')!),
      percent(trainium3Number(row, 'trace_spread_pct')!, 3),
    );

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { chart, engine } = modelByKey.get(entry.key)!;
    // The ceiling the series is measured against: one engine's, or both engines' for their sum.
    const ceiling = count(
      trainium3Chart(PSUM_SBUF_BANDWIDTH_RESULT, chart).references.find(
        (reference) => reference.metric === 'bytes_per_cycle',
      )!.value,
    );
    const head = {
      title: t.perCopy[chart](formatBytes(point.x)),
      subtitle: `${t.engines[engine]} · ${t.conditions[chart]}`,
      summary: summary(row),
    };
    const rate = {
      label: chart === COMBINED ? t.combinedRateLabel : t.rateLabel,
      value: t.rate(one(number('bytes_per_cycle'))),
    };
    const mbu = { label: t.mbuOf(ceiling), value: percent(number('mbu_pct')) };
    // The plotted quantity leads.
    const lead = metric === 'mbu_pct' ? [mbu, rate] : [rate, mbu];
    const equivalent = { label: t.gbpsLabel, value: t.gbps(one(number('bandwidth_gbps'))) };
    if (chart === COMBINED)
      return {
        ...head,
        metrics: [
          ...lead,
          { label: t.engines.scalar, value: t.rate(one(number('scalar_bytes_per_cycle'))) },
          { label: t.engines.vector, value: t.rate(one(number('vector_bytes_per_cycle'))) },
          equivalent,
          { label: t.windowRateLabel, value: t.rate(one(number('window_bytes_per_cycle'))) },
          { label: t.overlapLabel, value: percent(number('window_overlap_pct')) },
        ],
      };
    const time = [
      { label: t.copyTimeLabel, value: t.cycles(one(number('copy_time_cycles'))) },
      { label: t.overheadLabel(ceiling), value: t.cycles(one(number('overhead_cycles'))) },
      { label: t.deviceTimeLabel, value: t.nanoseconds(one(number('copy_time_ns'))) },
    ];
    const against =
      chart === BOTH
        ? [
            { label: t.aloneLabel, value: t.rate(one(number('alone_bytes_per_cycle'))) },
            { label: t.changeLabel, value: signedPercent(number('change_from_alone_pct'), 3) },
          ]
        : [];
    return {
      ...head,
      metrics:
        metric === 'copy_time_cycles'
          ? [...time, ...lead, equivalent, ...against]
          : [...lead, equivalent, ...against, ...time],
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <Trn3Select
            id="trainium3-psum-metric"
            label={t.metric}
            tooltip={t.metricTooltip}
            value={metric}
            options={PSUM_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
            onChange={setMetric}
            test={TEST}
            control="metric"
          />
        }
      />

      <Trn3LineChart
        key={metric}
        chartId="trainium3-psum-sbuf-bandwidth"
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'log', tickValues: sizeTicks, tickFormat: formatBytes }}
        y={
          metric === 'copy_time_cycles'
            ? { label: t.yLabels[metric], scale: 'log', tickFormat: count }
            : { label: t.yLabels[metric], scale: 'linear', tickFormat: count }
        }
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...psumCsvTable(PSUM_SBUF_BANDWIDTH_RESULT),
          notes: [
            t.csvNote,
            ...PSUM_SBUF_BANDWIDTH_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {t.titles[metric]}
              <HeadingQualifier>{t.subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={PSUM_SBUF_BANDWIDTH_RESULT} />}
      />
    </div>
  );
}
