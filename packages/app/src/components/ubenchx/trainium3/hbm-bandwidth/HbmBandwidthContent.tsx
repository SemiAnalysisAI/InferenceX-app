'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useChartChoice } from '@/hooks/useChartChoice';
import { chartFont, measureTextWidth } from '@/lib/d3-chart/dynamic-margins';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { useTrainium3Theme } from '../use-trainium3-theme';
import { Trn3MultiSelect } from '../Trn3MultiSelect';
import { Trn3Select } from '../Trn3Select';
import { HBM_BANDWIDTH_RESULT } from './result';
import { hbmSizeTicks } from './size-ticks';
import {
  HBM_DIRECTIONS,
  HBM_METRICS,
  HBM_SCOPES,
  hbmCsvTable,
  hbmMetric,
  hbmMetrics,
  hbmReferences,
  hbmSeries,
  type HbmMode,
  type HbmScope,
} from './view-model';

const TEST = 'hbm-bandwidth';

/**
 * A descriptor mode keeps one colour in both scopes and both directions. With both scopes drawn the
 * scope is the line style: 1 chip solid, 1 NeuronCore dashed. One scope alone is drawn solid, so
 * that dashes are not read as an estimate.
 */
const MODE_SLOT: Record<HbmMode, number> = { static: 0, hwdge: 1, swdge: 2 };
const NEURONCORE_DASH = '6 4';

const gbps = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${value.toFixed(1)}%`;
const signedPercent = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
const count = (value: number) => value.toLocaleString('en-US');

const STRINGS = {
  en: {
    aria: 'Trainium3 HBM bandwidth chart: DMA load and store by descriptor mode',
    access: 'Memory access',
    accessTooltip:
      'Load moves data from HBM into the on-chip SBUF; store moves it from SBUF back to HBM. The graph draws one at a time.',
    scope: 'Scope',
    scopeTooltip:
      'NeuronCore is 1 NeuronCore running alone. Chip is all eight NeuronCores of one Trainium3 running the same kernel at the same time. Select one or both. With both selected the graph draws memory bandwidth utilization (MBU), because 1 chip carries about eight times the GB/s of 1 NeuronCore.',
    scopeOptions: { 'one-neuroncore': 'NeuronCore', 'full-chip': 'Chip (8× NeuronCores)' },
    metric: 'Y-axis',
    metricTooltip:
      'Achieved bandwidth in GB/s, or memory bandwidth utilization (MBU): that bandwidth as a percentage of the HBM reference, which is Amazon’s 4.9 TB/s for 1 chip and one eighth of it (612.5 GB/s) for 1 NeuronCore. GB/s is offered with one scope selected.',
    metricHint: 'Both scopes selected: the Y-axis is MBU only.',
    metrics: {
      bandwidth_gbps: 'Bandwidth (GB/s)',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
    },
    titles: {
      bandwidth_gbps: 'HBM bandwidth by DMA descriptor mode',
      mbu_pct: 'Memory bandwidth utilization (MBU) by DMA descriptor mode',
    },
    titleAccess: { load: 'load (HBM → SBUF)', store: 'store (SBUF → HBM)' },
    title: (metric: string, access: string, scopes: string) => `${metric}: ${access}, ${scopes}`,
    scopeList: (scopes: readonly string[]) => scopes.join(' and '),
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp16, LNC=1',
    runDates: { 'one-neuroncore': '1 NeuronCore 2026-11-04', 'full-chip': '1 chip 2026-11-05' },
    xLabel: 'DMA copy message size',
    yLabels: {
      bandwidth_gbps: 'Achieved bandwidth (GB/s)',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
    },
    directions: { load: 'Load (HBM → SBUF)', store: 'Store (SBUF → HBM)' },
    modes: { static: 'Static descriptors', hwdge: 'Hardware DGE', swdge: 'Software DGE' },
    scopeNames: { 'full-chip': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    references: {
      'one-neuroncore': '1 NeuronCore’s share: 612.5 GB/s',
      'full-chip': 'Chip HBM (Amazon): 4.9 TB/s',
    },
    mbuReferences: {
      'one-neuroncore': '100% MBU: 612.5 GB/s per NeuronCore',
      'full-chip': '100% MBU: 4.9 TB/s per chip',
      both: '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore',
    },
    perCopy: (size: string) => `${size} per copy`,
    bandwidth: 'Bandwidth',
    chipBandwidth: 'Chip bandwidth',
    mbuOf: { 'one-neuroncore': 'MBU (of 612.5 GB/s)', 'full-chip': 'MBU (of 4.9 TB/s)' },
    range: 'Range over executions',
    burst: 'Burst',
    burstValue: (copies: string, total: string) => `${copies} copies, ${total}`,
    burstTime: 'Burst duration',
    engines: 'DMA engines',
    wholeKernel: 'Whole kernel',
    perCore: 'Mean per NeuronCore',
    coreRange: 'Slowest to fastest NeuronCore',
    alone: 'One NeuronCore alone',
    change: 'Change with eight running',
    partial: (share: string) =>
      `Partial capture: the trace holds ${share} of the burst, and the value covers that part only.`,
    csvNote: (access: string, scopes: string) => `Trainium3 HBM bandwidth: ${access}, ${scopes}`,
  },
  zh: {
    aria: 'Trainium3 HBM 带宽图表：不同描述符模式下的 DMA load 与 store',
    // zh pending: English placeholders below until the final translation pass.
    access: 'Memory access',
    accessTooltip:
      'Load moves data from HBM into the on-chip SBUF; store moves it from SBUF back to HBM. The graph draws one at a time.',
    scope: 'Scope',
    scopeTooltip:
      'NeuronCore is 1 NeuronCore running alone. Chip is all eight NeuronCores of one Trainium3 running the same kernel at the same time. Select one or both. With both selected the graph draws memory bandwidth utilization (MBU), because 1 chip carries about eight times the GB/s of 1 NeuronCore.',
    scopeOptions: { 'one-neuroncore': 'NeuronCore', 'full-chip': 'Chip (8× NeuronCores)' },
    metric: 'Y 轴',
    metricTooltip:
      'Achieved bandwidth in GB/s, or memory bandwidth utilization (MBU): that bandwidth as a percentage of the HBM reference, which is Amazon’s 4.9 TB/s for 1 chip and one eighth of it (612.5 GB/s) for 1 NeuronCore. GB/s is offered with one scope selected.',
    metricHint: 'Both scopes selected: the Y-axis is MBU only.',
    metrics: {
      bandwidth_gbps: '带宽（GB/s）',
      mbu_pct: 'Memory bandwidth utilization (MBU)',
    },
    titles: {
      bandwidth_gbps: 'HBM bandwidth by DMA descriptor mode',
      mbu_pct: 'Memory bandwidth utilization (MBU) by DMA descriptor mode',
    },
    titleAccess: { load: 'load (HBM → SBUF)', store: 'store (SBUF → HBM)' },
    title: (metric: string, access: string, scopes: string) => `${metric}: ${access}, ${scopes}`,
    scopeList: (scopes: readonly string[]) => scopes.join(' and '),
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · fp16, LNC=1',
    runDates: { 'one-neuroncore': '1 NeuronCore 2026-11-04', 'full-chip': '1 chip 2026-11-05' },
    xLabel: '单次 DMA 拷贝的消息大小',
    yLabels: {
      bandwidth_gbps: '实测带宽（GB/s）',
      mbu_pct: 'Memory bandwidth utilization (MBU, %)',
    },
    directions: { load: 'Load（HBM → SBUF）', store: 'Store（SBUF → HBM）' },
    modes: { static: '静态描述符', hwdge: '硬件 DGE', swdge: '软件 DGE' },
    scopeNames: { 'full-chip': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    references: {
      'one-neuroncore': '1 NeuronCore’s share: 612.5 GB/s',
      'full-chip': '整颗芯片的 HBM 带宽（Amazon）：4.9 TB/s',
    },
    mbuReferences: {
      'one-neuroncore': '100% MBU: 612.5 GB/s per NeuronCore',
      'full-chip': '100% MBU: 4.9 TB/s per chip',
      both: '100% MBU: 4.9 TB/s per chip, 612.5 GB/s per NeuronCore',
    },
    perCopy: (size: string) => `每次拷贝 ${size}`,
    bandwidth: '带宽',
    chipBandwidth: '整颗芯片带宽',
    mbuOf: { 'one-neuroncore': 'MBU (of 612.5 GB/s)', 'full-chip': 'MBU (of 4.9 TB/s)' },
    range: '各次执行的范围',
    burst: '突发传输',
    burstValue: (copies: string, total: string) => `${copies} 次拷贝，共 ${total}`,
    burstTime: '突发传输时长',
    engines: 'DMA 引擎数',
    wholeKernel: '整个 kernel',
    perCore: '每个 NeuronCore 平均',
    coreRange: '最慢至最快的 NeuronCore',
    alone: '单个 NeuronCore 独立运行',
    change: '八个同时运行时的变化',
    partial: (share: string) =>
      `采集不完整：trace 只记录了突发传输的 ${share}，数值仅覆盖这一部分。`,
    csvNote: (access: string, scopes: string) => `Trainium3 HBM bandwidth: ${access}, ${scopes}`,
  },
} as const;

export function HbmBandwidthContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [direction, setDirection] = useChartChoice('u_direction', HBM_DIRECTIONS);
  const [selection, setSelection] = useChartChoice('u_scopes', [...HBM_SCOPES, 'both'] as const);
  const scopes = useMemo<HbmScope[]>(
    () => (selection === 'both' ? [...HBM_SCOPES] : [selection]),
    [selection],
  );
  // The reader's own Y-axis choice. It comes back when a second scope, which forces MBU, is removed.
  const [preferredMetric, setPreferredMetric] = useChartChoice('u_metric', HBM_METRICS);
  const metric = hbmMetric(scopes, preferredMetric);
  const scopeNames = t.scopeList(scopes.map((scope) => t.scopeNames[scope]));

  const model = useMemo(
    () => hbmSeries(HBM_BANDWIDTH_RESULT, direction, metric, scopes),
    [direction, metric, scopes],
  );
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.modes[entry.mode],
        section: t.scopeNames[entry.scope],
        color: trainium3SeriesColor(MODE_SLOT[entry.mode], theme),
        dash: scopes.length > 1 && entry.scope === 'one-neuroncore' ? NEURONCORE_DASH : undefined,
        points: entry.points,
      })),
    [model, scopes, theme, t],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      hbmReferences(HBM_BANDWIDTH_RESULT, direction, metric, scopes).map((reference) => ({
        key: reference.key,
        value: reference.value,
        label: reference.scope ? t.references[reference.scope] : t.mbuReferences[selection],
        series: reference.series,
      })),
    [direction, metric, scopes, selection, t],
  );

  const sizes = useMemo(() => model[0].points.map((point) => point.x), [model]);

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { scope, direction: seriesDirection, mode } = modelByKey.get(entry.key)!;
    const captured = number('captured_fraction');
    const burst = {
      label: t.burst,
      value: t.burstValue(count(number('copies')), formatBytes(number('total_bytes'))),
    };
    return {
      title: t.perCopy(formatBytes(point.x)),
      subtitle: `${t.directions[seriesDirection]} · ${t.modes[mode]} · ${t.scopeNames[scope]}`,
      metrics:
        scope === 'one-neuroncore'
          ? [
              { label: t.bandwidth, value: `${gbps(number('bandwidth_gbps'))} GB/s` },
              { label: t.mbuOf[scope], value: percent(number('mbu_pct')) },
              {
                label: t.range,
                value: `${gbps(number('bandwidth_min_gbps'))}–${gbps(number('bandwidth_max_gbps'))} GB/s`,
              },
              burst,
              { label: t.burstTime, value: `${number('burst_us').toFixed(0)} µs` },
              { label: t.engines, value: count(number('dma_engines')) },
              { label: t.wholeKernel, value: `${gbps(number('whole_kernel_gbps'))} GB/s` },
            ]
          : [
              { label: t.chipBandwidth, value: `${gbps(number('bandwidth_gbps'))} GB/s` },
              { label: t.mbuOf[scope], value: percent(number('mbu_pct')) },
              { label: t.perCore, value: `${gbps(number('per_neuroncore_gbps'))} GB/s` },
              {
                label: t.coreRange,
                value: `${gbps(number('slowest_neuroncore_gbps'))}–${gbps(number('fastest_neuroncore_gbps'))} GB/s`,
              },
              { label: t.alone, value: `${gbps(number('alone_gbps'))} GB/s` },
              { label: t.change, value: signedPercent(number('change_from_alone_pct')) },
              burst,
            ],
      summary: captured < 1 ? t.partial(`${Math.round(captured * 100)}%`) : undefined,
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartSummary={[
          t.directions[direction],
          scopes.map((value) => t.scopeOptions[value]).join(', '),
          t.metrics[metric],
        ]}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-hbm-access"
              label={t.access}
              tooltip={t.accessTooltip}
              value={direction}
              options={HBM_DIRECTIONS.map((value) => ({ value, label: t.directions[value] }))}
              onChange={setDirection}
              test={TEST}
              control="memory_access"
            />
            <Trn3MultiSelect
              id="trainium3-hbm-scope"
              label={t.scope}
              tooltip={t.scopeTooltip}
              values={scopes}
              options={HBM_SCOPES.map((value) => ({ value, label: t.scopeOptions[value] }))}
              onChange={(next) => setSelection(next.length > 1 ? 'both' : next[0])}
              hint={scopes.length > 1 ? t.metricHint : undefined}
              test={TEST}
              control="scope"
            />
            <Trn3Select
              id="trainium3-hbm-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={hbmMetrics(scopes).map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setPreferredMetric}
              test={TEST}
              control="metric"
            />
          </>
        }
      />

      <Trn3LineChart
        key={`${direction}-${metric}-${scopes.join('+')}`}
        chartId="trainium3-hbm-bandwidth"
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          scale: 'log',
          tickValues: (scale) => {
            // PNGs use the page font, while the live D3 axis uses sans-serif.
            const exportFont = chartFont(12);
            return hbmSizeTicks(sizes, scale, (size) => {
              const text = formatBytes(size);
              return Math.max(
                measureTextWidth(text, '12px sans-serif'),
                measureTextWidth(text, exportFont),
              );
            });
          },
          tickFormat: formatBytes,
        }}
        y={{ label: t.yLabels[metric], scale: 'linear' }}
        references={references}
        tooltip={tooltip}
        csv={() => ({
          ...hbmCsvTable(HBM_BANDWIDTH_RESULT, direction, scopes),
          notes: [
            t.csvNote(t.directions[direction], scopeNames),
            ...HBM_BANDWIDTH_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title(t.titles[metric], t.titleAccess[direction], scopeNames)}
              <HeadingQualifier>
                {[t.subtitle, scopes.map((scope) => t.runDates[scope]).join(', ')].join(' · ')}
              </HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={HBM_BANDWIDTH_RESULT} />}
      />
    </div>
  );
}
