'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Chart, trainium3ChartTable, trainium3Number } from '../dataset';
import { trainium3SeriesColor } from '../palette';
import { Trn3Footer } from '../Trn3Footer';
import {
  useTrainium3Theme,
  type Trn3Point,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../Trn3LineChart';
import { Trn3Select } from '../Trn3Select';
import { MatmulChart, type MatmulReference } from './MatmulChart';
import {
  MATMUL_BURST_MATMULS,
  MATMUL_MODELS,
  MATMUL_MODES,
  MATMUL_PERFORMANCE_RESULT,
  MATMUL_WORKLOADS,
  matmulChartId,
  matmulModelCurve,
  matmulPeakRatios,
  type MatmulModeKey,
  type MatmulWorkload,
} from './result';

const TEST = 'matmul-performance';

const METRICS = [
  'throughput_tflops',
  'flop_utilization_pct',
  'ii_cycles',
  'latency_cycles',
] as const;
type Metric = (typeof METRICS)[number];

const UNTILED_DASH = '6 4';

/**
 * A number format and array shape keeps one palette slot in every state. Untiled kernels, which
 * leave part of the array idle, share the hue of their row-tiled twin and are dashed.
 */
/** The legend lists the three full-array modes, then the MXFP8 row-tiling comparison. */
type ModeSection = 'full-array' | 'row-tiling';
const MODE_STYLE: Record<MatmulModeKey, { slot: number; dash?: string; section: ModeSection }> = {
  bf16: { slot: 0, section: 'full-array' },
  fp8_double_row: { slot: 1, section: 'full-array' },
  mxfp8_full_array: { slot: 2, section: 'full-array' },
  mxfp8_kp64_tiled: { slot: 6, section: 'row-tiling' },
  mxfp8_kp64_untiled: { slot: 6, dash: UNTILED_DASH, section: 'row-tiling' },
  mxfp8_kp32_tiled: { slot: 4, section: 'row-tiling' },
  mxfp8_kp32_untiled: { slot: 4, dash: UNTILED_DASH, section: 'row-tiling' },
};

const N_TICKS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

const count = (value: number) => value.toLocaleString('en-US');
/** Three significant figures, with thousands separators. */
const rate = (value: number) => {
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : 2;
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
};
/** Peaks keep one decimal, as the published figures label them (78.6, 157.3, 314.6). */
const peakRate = (value: number) => value.toFixed(1);
const cycles = (value: number) => count(Math.round(value));
const percent = (value: number) => `${value.toFixed(1)}%`;
const times = (value: number) => `${value.toFixed(2)}×`;
const span = (min: number, max: number, format: (value: number) => string) =>
  format(min) === format(max) ? format(min) : `${format(min)}–${format(max)}`;

const STRINGS = {
  en: {
    aria: 'Trainium3 matmul performance chart: Tensor Engine throughput, initiation interval and latency by matmul mode',
    metric: 'Y-axis',
    metricTooltip:
      'Throughput in TFLOP/s; FLOP utilization, the same value as a percentage of the mode’s theoretical peak; or the initiation interval and the latency of one matmul in Tensor Engine cycles.',
    metrics: {
      throughput_tflops: 'Throughput (TFLOP/s)',
      flop_utilization_pct: 'FLOP Utilization (%)',
      ii_cycles: 'Initiation interval (cycles)',
      latency_cycles: 'Latency (cycles)',
    },
    workload: 'Workload',
    workloadTooltip:
      'Alternating loads a new stationary (LoadStationary) before every MultiplyMoving. Back-to-back reuses one stationary, so the burst is only MultiplyMoving instructions. The row-tiling kernels were only run alternating.',
    workloads: {
      alternating: 'Alternating stationary',
      'back-to-back': 'Back-to-back, one stationary',
    },
    titles: {
      throughput_tflops: 'Tensor Engine matmul throughput by mode',
      flop_utilization_pct: 'Matmul FLOP utilization by mode',
      ii_cycles: 'Matmul initiation interval by mode',
      latency_cycles: 'Matmul latency by mode',
    },
    workloadTitles: {
      alternating: 'alternating LoadStationary + MultiplyMoving',
      'back-to-back': 'back-to-back MultiplyMoving',
    },
    title: (metric: string, workload: string) => `${metric}: ${workload}`,
    subtitle:
      'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · one NeuronCore, LNC=1, M = 128 · 2026-11-10 to 2026-11-11',
    xLabel: 'N: moving columns per matmul',
    yLabels: {
      throughput_tflops: 'Throughput (TFLOP/s)',
      flop_utilization_pct: 'FLOP utilization (% of the mode’s peak)',
      ii_cycles: 'Initiation interval (Tensor Engine cycles at 2.4 GHz)',
      latency_cycles: 'Latency (Tensor Engine cycles at 2.4 GHz)',
    },
    modes: {
      bf16: 'BF16 (K=128)',
      fp8_double_row: 'FP8 double-row (K=256)',
      mxfp8_full_array: 'MXFP8, full array (Kp=128, K=512)',
      mxfp8_kp64_tiled: 'MXFP8, 2 row tiles of Kp=64',
      mxfp8_kp64_untiled: 'MXFP8, Kp=64 untiled',
      mxfp8_kp32_tiled: 'MXFP8, 4 row tiles of Kp=32',
      mxfp8_kp32_untiled: 'MXFP8, Kp=32 untiled',
    },
    legendSections: { 'full-array': 'Full array', 'row-tiling': 'MXFP8 row tiling' },
    legendModes: {
      bf16: 'BF16 (K=128)',
      fp8_double_row: 'FP8 double-row (K=256)',
      mxfp8_full_array: 'MXFP8 (Kp=128, K=512)',
      mxfp8_kp64_tiled: '2 row tiles of Kp=64',
      mxfp8_kp64_untiled: 'Kp=64 untiled',
      mxfp8_kp32_tiled: '4 row tiles of Kp=32',
      mxfp8_kp32_untiled: 'Kp=32 untiled',
    },
    workloadsShort: { alternating: 'alternating', 'back-to-back': 'back-to-back' },
    peakLine: (values: number, peak: string) =>
      `Peak at ${values} ${values === 1 ? 'value' : 'values'} per PE: ${peak} TFLOP/s`,
    ownPeak: 'Each mode’s own peak: 100%',
    modelLines: {
      ii_model: 'Model: N',
      ii_fit: 'Fit: N + 6',
      latency_model: 'Model: N + 254',
      latency_fit: 'Fit: N + 393',
    },
    tooltipTitle: (value: string) => `N = ${value}`,
    throughput: 'Throughput',
    utilizationOf: (peak: string) => `FLOP utilization (of ${peak} TFLOP/s)`,
    speedup: 'Speed-up over BF16',
    noBf16: 'BF16 not measured at this N',
    interval: (ns: string) => `Initiation interval (${ns} ns)`,
    latency: (ns: string) => `Latency (${ns} ns)`,
    cyclesValue: (value: string) => `${value} cycles`,
    shape: 'Matmul shape',
    shapePerTile: (tiles: number) => `Shape of each of ${tiles} row tiles`,
    shapeValue: (k: number, m: number, n: string) => `K=${k} · M=${m} · N=${n}`,
    executions: (dropped: number) =>
      dropped === 0
        ? 'Executions kept at full rate'
        : `Executions kept (${dropped} dropped: throttle never released)`,
    executionsValue: (kept: number, profiled: number) => `${kept} of ${profiled}`,
    range: 'Range over kept executions',
    intervalModels: 'Model N / fit N + 6',
    latencyModels: 'Model N + 254 / fit N + 393',
    rethrottled: (
      executions: number,
      kept: number,
      matmuls: string,
      burst: string,
      sustainedCycles: string,
      sustainedRate: string,
    ) =>
      `Re-throttled in ${executions} of ${kept} kept executions: full rate held for ${matmuls} of ${burst} matmuls, then ${sustainedCycles} cycles per matmul (${sustainedRate} TFLOP/s sustained).`,
    provenance: (file: string, core: number, index: number) =>
      `${file} · NeuronCore ${core} (chip ${index})`,
    warmup: (matmuls: number) => (matmuls === 0 ? 'no warmup' : `${matmuls} warmup matmuls`),
    superseded: (executions: number) => `re-run, replaces ${executions} earlier executions`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    csvNote: (title: string) => `Trainium3 matmul performance, ${title}`,
  },
  zh: {
    aria: 'Trainium3 matmul 性能图表：不同 matmul 模式下 Tensor Engine 的吞吐量、启动间隔与延迟',
    metric: 'Y 轴',
    // zh pending: English placeholder until the final translation pass.
    metricTooltip:
      'Throughput in TFLOP/s; FLOP utilization, the same value as a percentage of the mode’s theoretical peak; or the initiation interval and the latency of one matmul in Tensor Engine cycles.',
    metrics: {
      throughput_tflops: '吞吐量（TFLOP/s）',
      // zh pending
      flop_utilization_pct: 'FLOP Utilization (%)',
      ii_cycles: '启动间隔（周期）',
      latency_cycles: '延迟（周期）',
    },
    workload: '工作负载',
    workloadTooltip:
      '交替模式在每次 MultiplyMoving 之前都加载新的 stationary（LoadStationary）；连续模式复用同一个 stationary，整段只有 MultiplyMoving 指令。row tiling 的 kernel 只在交替模式下运行过。',
    workloads: {
      alternating: '交替 stationary',
      'back-to-back': '连续运行，同一 stationary',
    },
    titles: {
      throughput_tflops: '不同模式下 Tensor Engine 的 matmul 吞吐量',
      // zh pending
      flop_utilization_pct: 'Matmul FLOP utilization by mode',
      ii_cycles: '不同模式下 matmul 的启动间隔',
      latency_cycles: '不同模式下 matmul 的延迟',
    },
    workloadTitles: {
      alternating: '交替 LoadStationary + MultiplyMoving',
      'back-to-back': '连续 MultiplyMoving',
    },
    title: (metric: string, workload: string) => `${metric}：${workload}`,
    subtitle:
      'trn3.48xlarge，Trainium3 硅片修订版 v2 · Neuron SDK 2.33，NKI 0.7 · 单个 NeuronCore，LNC=1，M = 128 · 2026-11-10 至 2026-11-11',
    xLabel: 'N：每次 matmul 的 moving 列数',
    yLabels: {
      throughput_tflops: '吞吐量（TFLOP/s）',
      // zh pending
      flop_utilization_pct: 'FLOP utilization (% of the mode’s peak)',
      ii_cycles: '启动间隔（Tensor Engine 时钟周期，2.4 GHz）',
      latency_cycles: '延迟（Tensor Engine 时钟周期，2.4 GHz）',
    },
    modes: {
      bf16: 'BF16（K=128）',
      fp8_double_row: 'FP8 double-row（K=256）',
      mxfp8_full_array: 'MXFP8，整个阵列（Kp=128，K=512）',
      mxfp8_kp64_tiled: 'MXFP8，2 个 Kp=64 的 row tile',
      mxfp8_kp64_untiled: 'MXFP8，Kp=64，不做 row tiling',
      mxfp8_kp32_tiled: 'MXFP8，4 个 Kp=32 的 row tile',
      mxfp8_kp32_untiled: 'MXFP8，Kp=32，不做 row tiling',
    },
    // zh pending
    legendSections: { 'full-array': 'Full array', 'row-tiling': 'MXFP8 row tiling' },
    // zh pending
    legendModes: {
      bf16: 'BF16 (K=128)',
      fp8_double_row: 'FP8 double-row (K=256)',
      mxfp8_full_array: 'MXFP8 (Kp=128, K=512)',
      mxfp8_kp64_tiled: '2 row tiles of Kp=64',
      mxfp8_kp64_untiled: 'Kp=64 untiled',
      mxfp8_kp32_tiled: '4 row tiles of Kp=32',
      mxfp8_kp32_untiled: 'Kp=32 untiled',
    },
    workloadsShort: { alternating: '交替', 'back-to-back': '连续' },
    peakLine: (values: number, peak: string) => `每个 PE ${values} 个值时的峰值：${peak} TFLOP/s`,
    ownPeak: '各模式自身的峰值：100%',
    modelLines: {
      ii_model: '模型：N',
      ii_fit: '拟合：N + 6',
      latency_model: '模型：N + 254',
      latency_fit: '拟合：N + 393',
    },
    tooltipTitle: (value: string) => `N = ${value}`,
    throughput: '吞吐量',
    // zh pending
    utilizationOf: (peak: string) => `FLOP utilization (of ${peak} TFLOP/s)`,
    speedup: '相对 BF16 的加速比',
    noBf16: 'BF16 在该 N 下没有测量',
    interval: (ns: string) => `启动间隔（${ns} ns）`,
    latency: (ns: string) => `延迟（${ns} ns）`,
    cyclesValue: (value: string) => `${value} 个周期`,
    shape: 'matmul 形状',
    shapePerTile: (tiles: number) => `${tiles} 个 row tile 各自的形状`,
    shapeValue: (k: number, m: number, n: string) => `K=${k} · M=${m} · N=${n}`,
    executions: (dropped: number) =>
      dropped === 0 ? '保留的全速执行次数' : `保留的执行次数（剔除 ${dropped} 次：降频始终未解除）`,
    executionsValue: (kept: number, profiled: number) => `${profiled} 次中的 ${kept} 次`,
    range: '各次保留执行的范围',
    intervalModels: '模型 N / 拟合 N + 6',
    latencyModels: '模型 N + 254 / 拟合 N + 393',
    rethrottled: (
      executions: number,
      kept: number,
      matmuls: string,
      burst: string,
      sustainedCycles: string,
      sustainedRate: string,
    ) =>
      `保留的 ${kept} 次执行中有 ${executions} 次再次被降频：${burst} 次 matmul 中只有 ${matmuls} 次以全速运行，此后每次 matmul 需 ${sustainedCycles} 个周期（持续吞吐量 ${sustainedRate} TFLOP/s）。`,
    provenance: (file: string, core: number, index: number) =>
      `${file} · NeuronCore ${core}（${index} 号芯片）`,
    warmup: (matmuls: number) => (matmuls === 0 ? '无 warmup' : `warmup ${matmuls} 次 matmul`),
    superseded: (executions: number) => `重跑结果，替换此前的 ${executions} 次执行`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    csvNote: (title: string) => `Trainium3 matmul 性能，${title}`,
  },
} as const;

const MODE_BY_KEY = new Map(MATMUL_MODES.map((mode) => [mode.key, mode]));

export function MatmulPerformanceContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metric, setMetric] = useState<Metric>('throughput_tflops');
  const [workload, setWorkload] = useState<MatmulWorkload>('alternating');

  // The page draws the sweep over N. The sweep over M stays in the read-only API.
  const chart = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId('n', workload));
  const title = t.title(t.titles[metric], t.workloadTitles[workload]);

  const series = useMemo<Trn3Series[]>(
    () =>
      chart.series.map((entry) => {
        const mode = entry.dimensions.mode as MatmulModeKey;
        return {
          key: entry.key,
          label: t.legendModes[mode],
          section: t.legendSections[MODE_STYLE[mode].section],
          color: trainium3SeriesColor(MODE_STYLE[mode].slot, theme),
          dash: MODE_STYLE[mode].dash,
          points: entry.rows.flatMap((row) => {
            // A row without a value for the metric has no point.
            const y = trainium3Number(row, metric);
            return y === null
              ? []
              : [
                  {
                    x: trainium3Number(row, chart.x.key)!,
                    y,
                    seriesKey: entry.key,
                    flagged: trainium3Number(row, 'executions_rethrottled')! > 0,
                    row,
                  },
                ];
          }),
        };
      }),
    [chart, metric, theme, t],
  );

  const references = useMemo<MatmulReference[]>(() => {
    if (metric === 'flop_utilization_pct')
      return [{ key: 'own_peak', value: 100, label: t.ownPeak }];
    if (metric === 'throughput_tflops') {
      const ratios = matmulPeakRatios(chart);
      return chart.references.map((reference, index) => ({
        key: reference.key,
        value: reference.value,
        label: t.peakLine(ratios[index].value, peakRate(reference.value)),
        seriesKeys: MATMUL_MODES.filter((mode) => mode.peak_tflops === reference.value).map(
          (mode) => mode.key,
        ),
      }));
    }
    const from = N_TICKS[0];
    const to = N_TICKS.at(-1)!;
    return MATMUL_MODELS.filter((model) => model.metric === metric).map((model) => ({
      key: model.key,
      label: t.modelLines[model.key],
      points: matmulModelCurve(model, from, to),
      // The interval lines converge at large N, so the fit is labelled at its far end.
      labelAt: model.key === 'ii_fit' ? ('end' as const) : ('start' as const),
      labelSide: model.key === 'ii_fit' ? ('above' as const) : ('below' as const),
    }));
  }, [chart, metric, t]);

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const mode = MODE_BY_KEY.get(entry.key as MatmulModeKey)!;
    const speedup = trainium3Number(row, 'speedup_over_bf16');
    const dropped = number('executions_dropped');
    const rethrottled = number('executions_rethrottled');
    const superseded = number('executions_superseded');
    const provenance = [
      t.provenance(String(row.source_file), number('neuroncore'), number('chip')),
      t.warmup(number('warmup_matmuls')),
      ...(superseded > 0 ? [t.superseded(superseded)] : []),
    ].join(' · ');
    return {
      title: t.tooltipTitle(count(point.x)),
      subtitle: `${t.modes[mode.key]} · ${t.workloadsShort[workload]}`,
      metrics: [
        { label: t.throughput, value: `${rate(number('throughput_tflops'))} TFLOP/s` },
        {
          label: t.utilizationOf(peakRate(number('peak_tflops'))),
          value: percent(number('flop_utilization_pct')),
        },
        // BF16 against itself is 1 by definition, so its own tooltips leave the speed-up out.
        ...(mode.key === 'bf16'
          ? []
          : [
              speedup === null
                ? { label: t.noBf16, value: '–' }
                : { label: t.speedup, value: times(speedup) },
            ]),
        {
          label: t.interval(rate(number('ii_ns'))),
          value: t.cyclesValue(cycles(number('ii_cycles'))),
        },
        {
          label: t.latency(rate(number('latency_ns'))),
          value: t.cyclesValue(cycles(number('latency_cycles'))),
        },
        ...(metric === 'ii_cycles'
          ? [
              {
                label: t.intervalModels,
                value: `${cycles(number('ii_model_cycles'))} / ${cycles(number('ii_fit_cycles'))}`,
              },
            ]
          : []),
        ...(metric === 'latency_cycles'
          ? [
              {
                label: t.latencyModels,
                value: `${cycles(number('latency_model_cycles'))} / ${cycles(number('latency_fit_cycles'))}`,
              },
            ]
          : []),
        {
          label: mode.row_tiles > 1 ? t.shapePerTile(mode.row_tiles) : t.shape,
          value: t.shapeValue(
            number('k_contraction'),
            number('m_stationary_columns'),
            count(number('n_moving_columns')),
          ),
        },
        {
          label: t.executions(dropped),
          value: t.executionsValue(number('executions_kept'), number('executions_profiled')),
        },
        {
          label: t.range,
          value: `${span(number('throughput_min_tflops'), number('throughput_max_tflops'), rate)} TFLOP/s`,
        },
      ],
      summary: [
        ...(rethrottled > 0
          ? [
              t.rethrottled(
                rethrottled,
                number('executions_kept'),
                span(number('full_rate_matmuls_min'), number('full_rate_matmuls_max'), count),
                count(MATMUL_BURST_MATMULS),
                cycles(number('sustained_ii_cycles')),
                rate(number('sustained_tflops')),
              ),
            ]
          : []),
        provenance,
      ].join(' '),
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <>
            <Trn3Select
              id="trainium3-matmul-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            <Trn3Select
              id="trainium3-matmul-workload"
              label={t.workload}
              tooltip={t.workloadTooltip}
              value={workload}
              options={MATMUL_WORKLOADS.map((value) => ({ value, label: t.workloads[value] }))}
              onChange={setWorkload}
              test={TEST}
              control="workload"
            />
          </>
        }
      />

      <MatmulChart
        key={`${workload}-${metric}`}
        chartId={`trainium3-matmul-${chart.id}`}
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'log', tickValues: N_TICKS, tickFormat: count }}
        y={{
          label: t.yLabels[metric],
          scale: metric === 'ii_cycles' || metric === 'latency_cycles' ? 'log2' : 'linear',
          max: metric === 'flop_utilization_pct' ? 100 : undefined,
          tickFormat: metric === 'ii_cycles' || metric === 'latency_cycles' ? count : undefined,
        }}
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...trainium3ChartTable(chart),
          notes: [
            t.csvNote(title),
            ...MATMUL_PERFORMANCE_RESULT.metadata.sources.map((source) => source.url),
          ],
        })}
        caption={
          <div className="md:pr-24">
            <Heading as="h2" level="card">
              {title}
              <HeadingQualifier>{t.subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={MATMUL_PERFORMANCE_RESULT} />}
      />
    </div>
  );
}
