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
  MATMUL_AXES,
  MATMUL_BURST_MATMULS,
  MATMUL_MODELS,
  MATMUL_MODES,
  MATMUL_PERFORMANCE_RESULT,
  MATMUL_WORKLOADS,
  matmulChartId,
  matmulModelCurve,
  matmulPeakRatios,
  type MatmulAxis,
  type MatmulModeKey,
  type MatmulWorkload,
} from './result';

const TEST = 'matmul-performance';

const METRICS = [
  'throughput_tflops',
  'peak_share_pct',
  'speedup_over_bf16',
  'ii_cycles',
  'latency_cycles',
] as const;
type Metric = (typeof METRICS)[number];

const UNTILED_DASH = '6 4';

/**
 * A number format and array shape keeps one palette slot in every state. Untiled kernels, which
 * leave part of the array idle, share the hue of their row-tiled twin and are dashed.
 */
const MODE_STYLE: Record<MatmulModeKey, { slot: number; dash?: string }> = {
  bf16: { slot: 0 },
  fp8_double_row: { slot: 1 },
  mxfp8_full_array: { slot: 2 },
  mxfp8_kp64_tiled: { slot: 6 },
  mxfp8_kp64_untiled: { slot: 6, dash: UNTILED_DASH },
  mxfp8_kp32_tiled: { slot: 4 },
  mxfp8_kp32_untiled: { slot: 4, dash: UNTILED_DASH },
};

/** The M sweep is BF16 only, so every line keeps the BF16 colour and N is the dash pattern. */
const M_SWEEP_DASH: Record<string, string | undefined> = {
  bf16_n128: UNTILED_DASH,
  bf16_n512: undefined,
  bf16_n4096: '10 3 2 3',
};

const N_TICKS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];
const M_TICKS = [16, 32, 64, 96, 128];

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
      'Throughput in TFLOP/s; the same value as a share of the mode’s theoretical peak, or as a speed-up over BF16 at the same N; or the initiation interval and the latency of one matmul in Tensor Engine cycles.',
    metrics: {
      throughput_tflops: 'Throughput (TFLOP/s)',
      peak_share_pct: 'Share of the mode’s peak (%)',
      speedup_over_bf16: 'Speed-up over BF16 (×)',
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
    axis: 'X-axis',
    axisTooltip:
      'N is the number of moving columns streamed per matmul; every mode was swept over N at M = 128. M is the stationary width; only BF16 was swept over it.',
    axes: {
      n: 'N sweep (moving columns)',
      m: 'M sweep (stationary, BF16 only)',
    },
    titles: {
      n: {
        throughput_tflops: 'Tensor Engine matmul throughput by mode',
        peak_share_pct: 'Matmul throughput as a share of each mode’s peak',
        speedup_over_bf16: 'Matmul speed-up over BF16 by mode',
        ii_cycles: 'Matmul initiation interval by mode',
        latency_cycles: 'Matmul latency by mode',
      },
      m: {
        throughput_tflops: 'BF16 matmul throughput across the stationary width M',
        peak_share_pct: 'BF16 matmul throughput as a share of the peak for M',
        speedup_over_bf16: 'BF16 matmul throughput across the stationary width M',
        ii_cycles: 'BF16 matmul initiation interval across the stationary width M',
        latency_cycles: 'BF16 matmul latency across the stationary width M',
      },
    },
    workloadTitles: {
      alternating: 'alternating LoadStationary + MultiplyMoving',
      'back-to-back': 'back-to-back MultiplyMoving',
    },
    title: (metric: string, workload: string) => `${metric}: ${workload}`,
    subtitles: {
      n: 'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · one NeuronCore, LNC=1, M = 128 · 2026-11-10 to 2026-11-11',
      m: 'trn3.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · one NeuronCore, LNC=1, K = 128 · 2026-11-10',
    },
    xLabels: {
      n: 'N: moving columns per matmul',
      m: 'M: stationary columns per matmul',
    },
    yLabels: {
      throughput_tflops: 'Throughput (TFLOP/s)',
      peak_share_pct: 'Share of the mode’s peak throughput (%)',
      speedup_over_bf16: 'Speed-up over BF16 at the same N (×)',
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
    mSeries: (n: string) => `BF16, N=${n}`,
    workloadsShort: { alternating: 'alternating', 'back-to-back': 'back-to-back' },
    peakLine: (values: number, peak: string) =>
      `Peak at ${values} ${values === 1 ? 'value' : 'values'} per PE: ${peak} TFLOP/s`,
    ownPeak: 'Each mode’s own peak: 100%',
    mOwnPeak: 'Peak for M columns: 100%',
    ratioLine: (ratio: number) =>
      ratio === 1 ? '1× (BF16)' : `${ratio}× ceiling: ${ratio} values per PE`,
    modelLines: {
      ii_model: 'Model: N',
      ii_fit: 'Fit: N + 6',
      latency_model: 'Model: N + 254',
      latency_fit: 'Fit: N + 393',
    },
    mPeakLine: 'Peak for M columns: 0.6144 × M TFLOP/s',
    mFitLine: (formula: string, n: string, value: string) =>
      `Fit ${formula} at N=${n}: ${value} cycles`,
    tooltipTitle: { n: (value: string) => `N = ${value}`, m: (value: string) => `M = ${value}` },
    throughput: 'Throughput',
    shareOf: (peak: string) => `Share of the ${peak} TFLOP/s peak`,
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
    metricTooltip:
      '吞吐量（TFLOP/s）；同一数值占该模式理论峰值的比例，或相对同一 N 下 BF16 的加速比；以及单次 matmul 的启动间隔和延迟（以 Tensor Engine 时钟周期计）。',
    metrics: {
      throughput_tflops: '吞吐量（TFLOP/s）',
      peak_share_pct: '占该模式峰值的比例（%）',
      speedup_over_bf16: '相对 BF16 的加速比（×）',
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
    axis: 'X 轴',
    axisTooltip:
      'N 是每次 matmul 流入的 moving 列数，所有模式都在 M = 128 下扫描了 N。M 是 stationary 的宽度，只有 BF16 扫描了 M。',
    axes: {
      n: '扫描 N（moving 列数）',
      m: '扫描 M（stationary，仅 BF16）',
    },
    titles: {
      n: {
        throughput_tflops: '不同模式下 Tensor Engine 的 matmul 吞吐量',
        peak_share_pct: 'matmul 吞吐量占各模式峰值的比例',
        speedup_over_bf16: '不同模式下 matmul 相对 BF16 的加速比',
        ii_cycles: '不同模式下 matmul 的启动间隔',
        latency_cycles: '不同模式下 matmul 的延迟',
      },
      m: {
        throughput_tflops: 'BF16 matmul 吞吐量随 stationary 宽度 M 的变化',
        peak_share_pct: 'BF16 matmul 吞吐量占对应 M 峰值的比例',
        speedup_over_bf16: 'BF16 matmul 吞吐量随 stationary 宽度 M 的变化',
        ii_cycles: 'BF16 matmul 启动间隔随 stationary 宽度 M 的变化',
        latency_cycles: 'BF16 matmul 延迟随 stationary 宽度 M 的变化',
      },
    },
    workloadTitles: {
      alternating: '交替 LoadStationary + MultiplyMoving',
      'back-to-back': '连续 MultiplyMoving',
    },
    title: (metric: string, workload: string) => `${metric}：${workload}`,
    subtitles: {
      n: 'trn3.48xlarge，Trainium3 硅片修订版 v2 · Neuron SDK 2.33，NKI 0.7 · 单个 NeuronCore，LNC=1，M = 128 · 2026-11-10 至 2026-11-11',
      m: 'trn3.48xlarge，Trainium3 硅片修订版 v2 · Neuron SDK 2.33，NKI 0.7 · 单个 NeuronCore，LNC=1，K = 128 · 2026-11-10',
    },
    xLabels: {
      n: 'N：每次 matmul 的 moving 列数',
      m: 'M：每次 matmul 的 stationary 列数',
    },
    yLabels: {
      throughput_tflops: '吞吐量（TFLOP/s）',
      peak_share_pct: '吞吐量占该模式峰值的比例（%）',
      speedup_over_bf16: '同一 N 下相对 BF16 的加速比（×）',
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
    mSeries: (n: string) => `BF16，N=${n}`,
    workloadsShort: { alternating: '交替', 'back-to-back': '连续' },
    peakLine: (values: number, peak: string) => `每个 PE ${values} 个值时的峰值：${peak} TFLOP/s`,
    ownPeak: '各模式自身的峰值：100%',
    mOwnPeak: 'M 列对应的峰值：100%',
    ratioLine: (ratio: number) =>
      ratio === 1 ? '1×（BF16）' : `${ratio}× 上限：每个 PE ${ratio} 个值`,
    modelLines: {
      ii_model: '模型：N',
      ii_fit: '拟合：N + 6',
      latency_model: '模型：N + 254',
      latency_fit: '拟合：N + 393',
    },
    mPeakLine: 'M 列对应的峰值：0.6144 × M TFLOP/s',
    mFitLine: (formula: string, n: string, value: string) =>
      `N=${n} 时的拟合值 ${formula}：${value} 个周期`,
    tooltipTitle: { n: (value: string) => `N = ${value}`, m: (value: string) => `M = ${value}` },
    throughput: '吞吐量',
    shareOf: (peak: string) => `占 ${peak} TFLOP/s 峰值的比例`,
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
const BF16 = MODE_BY_KEY.get('bf16')!;

export function MatmulPerformanceContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const [metricChoice, setMetric] = useState<Metric>('throughput_tflops');
  const [workload, setWorkload] = useState<MatmulWorkload>('alternating');
  const [axis, setAxis] = useState<MatmulAxis>('n');

  // BF16 is the only mode in the M sweep, so a speed-up over BF16 has nothing to show there.
  const metrics: readonly Metric[] =
    axis === 'n' ? METRICS : METRICS.filter((key) => key !== 'speedup_over_bf16');
  const metric = metrics.includes(metricChoice) ? metricChoice : 'throughput_tflops';

  const chart = trainium3Chart(MATMUL_PERFORMANCE_RESULT, matmulChartId(axis, workload));
  const title = t.title(t.titles[axis][metric], t.workloadTitles[workload]);

  const series = useMemo<Trn3Series[]>(
    () =>
      chart.series.map((entry) => {
        const mode = entry.dimensions.mode as MatmulModeKey;
        return {
          key: entry.key,
          label:
            axis === 'n'
              ? t.modes[mode]
              : t.mSeries(count(Number(entry.dimensions.n_moving_columns))),
          color: trainium3SeriesColor(MODE_STYLE[mode].slot, theme),
          dash: axis === 'n' ? MODE_STYLE[mode].dash : M_SWEEP_DASH[entry.key],
          points: entry.rows.flatMap((row) => {
            // A speed-up exists only where BF16 was measured at the same N: no point otherwise.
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
    [chart, axis, metric, theme, t],
  );

  const references = useMemo<MatmulReference[]>(() => {
    if (metric === 'peak_share_pct')
      return [{ key: 'own_peak', value: 100, label: axis === 'm' ? t.mOwnPeak : t.ownPeak }];
    if (axis === 'm') {
      const first = chart.series[0].rows;
      if (metric === 'throughput_tflops')
        return [
          {
            key: 'peak_for_m',
            label: t.mPeakLine,
            labelAt: 'end',
            points: first.map((row) => ({
              x: trainium3Number(row, 'm_stationary_columns')!,
              y: trainium3Number(row, 'peak_tflops')!,
            })),
          },
        ];
      const fit = metric === 'ii_cycles' ? 'ii_fit' : 'latency_fit';
      return chart.series.map((entry) => ({
        key: `${fit}_${entry.key}`,
        value: trainium3Number(entry.rows[0], `${fit}_cycles`)!,
        label: t.mFitLine(
          t.modelLines[fit].slice(t.modelLines[fit].indexOf('N')),
          count(Number(entry.dimensions.n_moving_columns)),
          cycles(trainium3Number(entry.rows[0], `${fit}_cycles`)!),
        ),
        seriesKeys: [entry.key],
      }));
    }
    if (metric === 'throughput_tflops' || metric === 'speedup_over_bf16') {
      const ratios = matmulPeakRatios(chart);
      return chart.references.map((reference, index) => ({
        key: reference.key,
        value: metric === 'throughput_tflops' ? reference.value : ratios[index].value,
        label:
          metric === 'throughput_tflops'
            ? t.peakLine(ratios[index].value, peakRate(reference.value))
            : t.ratioLine(ratios[index].value),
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
  }, [chart, axis, metric, t]);

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const mode = axis === 'n' ? MODE_BY_KEY.get(entry.key as MatmulModeKey)! : BF16;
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
      title: t.tooltipTitle[axis](count(point.x)),
      subtitle: `${entry.label} · ${t.workloadsShort[workload]}`,
      metrics: [
        { label: t.throughput, value: `${rate(number('throughput_tflops'))} TFLOP/s` },
        {
          label: t.shareOf(peakRate(number('peak_tflops'))),
          value: percent(number('peak_share_pct')),
        },
        // BF16 against itself is 1 by definition, so its own tooltips leave the speed-up out.
        ...(axis === 'n' && mode.key !== 'bf16'
          ? [
              speedup === null
                ? { label: t.noBf16, value: '–' }
                : { label: t.speedup, value: times(speedup) },
            ]
          : []),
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
              options={metrics.map((value) => ({ value, label: t.metrics[value] }))}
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
            <Trn3Select
              id="trainium3-matmul-axis"
              label={t.axis}
              tooltip={t.axisTooltip}
              value={axis}
              options={MATMUL_AXES.map((value) => ({ value, label: t.axes[value] }))}
              onChange={setAxis}
              test={TEST}
              control="x_axis"
            />
          </>
        }
      />

      <MatmulChart
        key={`${axis}-${workload}-${metric}`}
        chartId={`trainium3-matmul-${chart.id}`}
        test={TEST}
        series={series}
        x={
          axis === 'n'
            ? { label: t.xLabels.n, scale: 'log', tickValues: N_TICKS, tickFormat: count }
            : { label: t.xLabels.m, scale: 'linear', tickValues: M_TICKS, tickFormat: count }
        }
        y={{
          label: t.yLabels[metric],
          scale: metric === 'ii_cycles' || metric === 'latency_cycles' ? 'log2' : 'linear',
          max: metric === 'peak_share_pct' ? 100 : undefined,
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
              <HeadingQualifier>{t.subtitles[axis]}</HeadingQualifier>
            </Heading>
          </div>
        }
        footer={<Trn3Footer result={MATMUL_PERFORMANCE_RESULT} />}
      />
    </div>
  );
}
