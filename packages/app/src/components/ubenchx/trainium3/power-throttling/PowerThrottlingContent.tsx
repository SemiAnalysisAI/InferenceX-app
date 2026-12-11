'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { Card } from '@/components/ui/card';
import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { sourceLinkClassName } from '@/components/ui/result-context';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { track } from '@/lib/analytics/analytics';
import { localePath } from '@/lib/i18n/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { trainium3Chart, trainium3Number, type Trainium3Chart } from '../dataset';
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
import {
  POWER_CLOCKS,
  POWER_RUNS,
  POWER_THROTTLING_RESULT,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';
import {
  POWER_METRICS,
  powerCsvTable,
  powerReferences,
  powerSeries,
  type PowerMetric,
  type PowerSeries,
} from './view-model';

const TEST = 'power-throttling';
const CHART_ID = 'trainium3-power-throttling';
const CHIP: PowerScope = 'eight-neuroncores';

/**
 * A precision keeps one colour for 1 chip and for 1 NeuronCore; BF16, FP8 double-row and MXFP8
 * have the slots they have on the Matmul Performance graph. The scope is the line style, as on
 * the HBM graph: 1 chip solid, 1 NeuronCore dashed.
 */
const PRECISION_SLOT: Record<PowerPrecision, number> = {
  bf16: 0,
  'fp8-double-row': 1,
  mxfp8: 2,
  mxfp4: 3,
};
const ONE_NEURONCORE_DASH = '6 4';

const one = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = (value: number) => `${value.toFixed(1)}%`;
const seconds = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const level = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const number = (run: PowerRun, column: string) => trainium3Number(run.row, column)!;

const runOf = (precision: PowerPrecision, scope: PowerScope, clock: PowerClock): PowerRun =>
  POWER_RUNS.find(
    (run) => run.precision === precision && run.scope === scope && run.clock === clock,
  )!;

/** The share of a run's probe that the profiler attributed to sources of one kind. */
const probeShare = (run: PowerRun, prefix: string) =>
  run.probe.sources
    .filter((source) => source.source.startsWith(prefix))
    .reduce((sum, source) => sum + source.sharePct, 0);

const THROTTLED = POWER_RUNS.filter((run) => probeShare(run, 'power_') > 0);

/** The measured values the notes and the methodology quote, read from the result. */
const QUOTED = {
  unthrottledAllowed: percent(number(runOf('bf16', 'one-neuroncore', '2400mhz'), 'allowed_pct')),
  utilization: (precision: PowerPrecision, scope: PowerScope, clock: PowerClock) =>
    percent(number(runOf(precision, scope, clock), 'utilization_pct')),
  windowFrom: (scope: PowerScope) =>
    seconds(number(runOf('bf16', scope, '2400mhz'), 'window_from_s')),
  windowTo: (scope: PowerScope) => seconds(number(runOf('bf16', scope, '2400mhz'), 'window_to_s')),
  runSeconds: (scope: PowerScope) => seconds(number(runOf('bf16', scope, '2400mhz'), 'run_s')),
  samples: (scope: PowerScope) => String(number(runOf('bf16', scope, '2400mhz'), 'samples')),
  throttledRuns: String(THROTTLED.length),
  powerShareMin: percent(Math.min(...THROTTLED.map((run) => probeShare(run, 'power_')))),
  powerShareMax: percent(Math.max(...THROTTLED.map((run) => probeShare(run, 'power_')))),
  tempShareMax: percent(Math.max(...POWER_RUNS.map((run) => probeShare(run, 'temp_')))),
} as const;

type Quoted = typeof QUOTED;

/** Throughput means the notes quote; they come with the timelines. */
interface QuotedRates {
  /** MXFP8 on 1 chip, TFLOP/s per NeuronCore, at each clock. */
  mxfp8Chip: Record<PowerClock, string>;
}

type QuotedWithRates = Quoted & QuotedRates;

const STRINGS = {
  en: {
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization, allowed rate and throughput over time for 1 chip and 1 NeuronCore',
    metric: 'Y-axis',
    metricTooltip:
      'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the chip’s own counters. The allowed rate is the driver’s throttle level, where 255 of 255 is full rate. Throughput is the counters’ TFLOP/s divided by the NeuronCores that run.',
    metrics: {
      utilization_pct: 'Tensor Engine utilization (MFU)',
      allowed_pct: 'Allowed rate (throttle level)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    clock: 'Tensor Engine clock',
    clockTooltip:
      'The Tensor Engine clock of the runs on the graph: 2.4 GHz, the node as it was found, or 2.0 GHz under the clock-limited profile 2.0ghz_tpb_1.2ghz_soc. Percentages are of the peak at the selected clock; throughput in TFLOP/s compares the two clocks directly.',
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    titles: {
      utilization_pct: (clock: string) =>
        `Tensor Engine utilization (MFU) under sustained matmul at ${clock}`,
      allowed_pct: (clock: string) =>
        `Tensor Engine allowed rate (throttle level) under sustained matmul at ${clock}`,
      tflops_per_neuroncore: (clock: string) =>
        `Sustained matmul throughput per NeuronCore at ${clock}`,
    },
    subtitles: {
      '2400mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · node as found (MXFP4: profile 2.4ghz_tpb_1.2ghz_soc) · 2026-11-24',
      '2000mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · profile 2.0ghz_tpb_1.2ghz_soc · 2026-11-24',
    },
    xLabel: 'Seconds since the kernels started',
    yLabels: {
      utilization_pct: 'Tensor Engine utilization (MFU, % of peak)',
      allowed_pct: 'Allowed rate (% of full rate)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, scope: string, mean: string) => `${precision} (${scope}): ${mean}`,
    values: {
      utilization_pct: percent,
      allowed_pct: percent,
      tflops_per_neuroncore: (value: number) => `${one(value)} TFLOP/s`,
    },
    references: {
      full: {
        utilization_pct: '100% MFU: the model peak',
        allowed_pct: '100%: throttle level 255 of 255',
      },
      peak: (names: string, value: string) => `${names} peak: ${value} TFLOP/s`,
      window: (from: string) => `1 chip: mean from ${from} s`,
    },
    and: ' and ',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, clock: string) =>
      `${precision} · ${scope} · ${clock}`,
    utilizationLabel: 'Utilization (MFU)',
    allowedLabel: 'Allowed rate',
    levelLabel: 'Throttle level',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: 'Across the eight NeuronCores',
    throughputLabel: 'Throughput per NeuronCore',
    meanLabel: (from: string, to: string) => `Mean, ${from} to ${to} s`,
    probeLabel: (start: string) => `Profiler probe at ${start} s`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    flagSettling:
      'For about 1.5 s after a start the driver’s throttle level still includes idle time.',
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    loading: 'Loading the run timelines…',
    loadError: 'The run timelines could not be loaded.',
    retry: 'Try again',
    notes: {
      definition:
        'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the Trainium3’s own counters. 100% is a model, not a measurement: 2·K·M FLOPs in every clock cycle on every NeuronCore, at the selected clock. The allowed rate is the driver’s throttle level, where 255 is full rate. For burst throughput before any throttle, see ',
      matmulLink: 'Matmul Performance',
      definitionAfter: '.',
      series: (q: Quoted) =>
        `Solid lines are 1 chip: all eight NeuronCores of one Trainium3 running the same kernel for ${q.runSeconds(CHIP)} s. Dashed lines are 1 NeuronCore running alone for ${q.runSeconds('one-neuroncore')} s. A line stops where the profiler probe of its run starts (${q.windowTo(CHIP)} s and ${q.windowTo('one-neuroncore')} s). The value in each legend entry is the mean after the throttle has settled: ${q.windowFrom(CHIP)} to ${q.windowTo(CHIP)} s for 1 chip, ${q.windowFrom('one-neuroncore')} to ${q.windowTo('one-neuroncore')} s for 1 NeuronCore. Click a legend entry to hide or show its series.`,
      finding: {
        '2400mhz': (q: Quoted) =>
          `At 2.4 GHz, 1 NeuronCore running alone is not throttled in any precision: its allowed rate reads ${q.unthrottledAllowed}, the value of a running, unthrottled NeuronCore. With the whole chip running, BF16 keeps ${q.utilization('bf16', CHIP, '2400mhz')}, while FP8 double-row, MXFP4 and MXFP8 are throttled to ${q.utilization('fp8-double-row', CHIP, '2400mhz')}, ${q.utilization('mxfp4', CHIP, '2400mhz')} and ${q.utilization('mxfp8', CHIP, '2400mhz')}.`,
        '2000mhz': (q: QuotedWithRates) =>
          `At 2.0 GHz only MXFP8 on the whole chip is throttled, to ${q.utilization('mxfp8', CHIP, '2000mhz')}. Here 100% is the peak at 2.0 GHz, five sixths of the 2.4 GHz peak, so compare the two clocks in TFLOP/s: MXFP8 on 1 chip delivers ${q.mxfp8Chip['2000mhz']} TFLOP/s per NeuronCore at 2.0 GHz and ${q.mxfp8Chip['2400mhz']} at 2.4 GHz.`,
      },
      cause: (q: Quoted) =>
        `The sysfs record gives no cause for the throttle. A profiler probe of about 2 s on one NeuronCore near the end of each run does: in the ${q.throttledRuns} throttled runs it names power_3 for ${q.powerShareMin} to ${q.powerShareMax} of the probe and temp_0 for at most ${q.tempShareMax}; each point’s tooltip lists the sources of its run. The names are the profiler’s and are read as power and temperature by name. Power and temperature themselves were not measured. This is one Trainium3 of one node; upstream measured a second node that was throttled more in every mode.`,
      article: (q: Quoted) =>
        `The article’s ${q.utilization('mxfp8', CHIP, '2400mhz')} and ${q.utilization('mxfp8', CHIP, '2000mhz')} for MXFP8 are the 1 chip legend values at 2.4 GHz and 2.0 GHz. MXFP4 on 1 chip at 2.4 GHz is ${q.utilization('mxfp4', CHIP, '2400mhz')} in the public data; the article says around 90%.`,
    },
    methodology: (q: Quoted) => [
      'Each NeuronCore runs one NKI kernel that streams matmuls in an on-device loop with a fixed stationary tile, M = 128 and N = 512: BF16 (K = 128), FP8 double-row (K = 256), MXFP8 and MXFP4 (K = 512). One NeuronCore runs alone for 60 s, then all eight NeuronCores of the same Trainium3 run at once for 180 s.',
      'The 2.4 GHz runs are the node as found for BF16, FP8 double-row and MXFP8: its active profile cannot be read, and the TensorE clock was measured at 2.4 GHz. MXFP4 was measured in a separate session with the profile 2.4ghz_tpb_1.2ghz_soc set explicitly. The 2.0 GHz runs use 2.0ghz_tpb_1.2ghz_soc. The profile tool sets every Neuron device of the node; only one Trainium3 ran kernels.',
      'A host process reads two sysfs records per NeuronCore every 0.5 s. From the TensorE counters it takes the share of clock cycles that stream a matmul column since the previous sample, which does not depend on host timing, and the clock itself. From the driver’s throttle statistic it takes the mean level of its last window of about 0.9 s, out of 255. The counter units are inferred from the measurements, not documented by AWS.',
      `For 1 chip each point is the mean over the eight NeuronCores of one 0.5 s sweep, and time counts from the first sweep of the run, which is left out because its interval straddles the start. A legend value is the mean of the sweeps from ${q.windowFrom(CHIP)} s to ${q.windowTo(CHIP)} s (${q.samples(CHIP)} samples). For 1 NeuronCore it is the running NeuronCore’s mean from ${q.windowFrom('one-neuroncore')} s to ${q.windowTo('one-neuroncore')} s (${q.samples('one-neuroncore')} samples). Throughput per NeuronCore is the counters’ TFLOP/s summed over the running NeuronCores and divided by their number.`,
      'Twelve seconds before the end of each run core 0 runs one profiled execution. Arming the profiler pauses that core for about a second, the other cores speed up meanwhile, and the probed core’s sysfs level stops updating, so the lines stop at the probe and the legend values use only the time before it. The first sample of a one-NeuronCore run is not drawn either: the kernel started inside that 0.5 s interval, so the sample is partly idle time. Both kinds of sample are in the API and the CSV, flagged probe_active and partial_interval.',
      'The throttle engages 1 to 2 s after the eight NeuronCores start, is deepest at about 15 to 25 s and settles by about 90 s, so the first minute sits below the legend value. Host wall-clock timing over the whole window gives slightly different numbers where the throttle was still settling: 68.7% and 84.3% for MXFP8 instead of 68.6% and 84.5%.',
      `A running, unthrottled NeuronCore reads level 253 of 255 (${q.unthrottledAllowed}), because the level drops to one half for about 20 µs between loop iterations. Measured on one Trainium3 of one trn3n.48xlarge with revision-v2 silicon on 2026-11-24, with Neuron SDK 2.33 and NKI 0.7. Results are not checked against a reference, and the host driver and firmware versions were not recorded.`,
    ],
    csvNote:
      'Trainium3 power throttling: every 0.5 s sample of the sixteen runs (four precisions, 1 chip and 1 NeuronCore, 2.4 GHz and 2.0 GHz)',
  },
  // zh pending: the English of this view is still being settled. Keys whose text is new or
  // changed hold the English text until the one translation pass at the end.
  zh: {
    aria: 'Trainium3 power throttling chart: Tensor Engine utilization, allowed rate and throughput over time for 1 chip and 1 NeuronCore',
    metric: 'Y-axis',
    metricTooltip:
      'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the chip’s own counters. The allowed rate is the driver’s throttle level, where 255 of 255 is full rate. Throughput is the counters’ TFLOP/s divided by the NeuronCores that run.',
    metrics: {
      utilization_pct: 'Tensor Engine utilization (MFU)',
      allowed_pct: 'Allowed rate (throttle level)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    clock: 'Tensor Engine clock',
    clockTooltip:
      'The Tensor Engine clock of the runs on the graph: 2.4 GHz, the node as it was found, or 2.0 GHz under the clock-limited profile 2.0ghz_tpb_1.2ghz_soc. Percentages are of the peak at the selected clock; throughput in TFLOP/s compares the two clocks directly.',
    clocks: { '2400mhz': '2.4 GHz', '2000mhz': '2.0 GHz' },
    titles: {
      utilization_pct: (clock: string) =>
        `Tensor Engine utilization (MFU) under sustained matmul at ${clock}`,
      allowed_pct: (clock: string) =>
        `Tensor Engine allowed rate (throttle level) under sustained matmul at ${clock}`,
      tflops_per_neuroncore: (clock: string) =>
        `Sustained matmul throughput per NeuronCore at ${clock}`,
    },
    subtitles: {
      '2400mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · node as found (MXFP4: profile 2.4ghz_tpb_1.2ghz_soc) · 2026-11-24',
      '2000mhz':
        'trn3n.48xlarge, Trainium3 silicon revision v2 · Neuron SDK 2.33, NKI 0.7 · M = 128, N = 512, LNC=1 · profile 2.0ghz_tpb_1.2ghz_soc · 2026-11-24',
    },
    xLabel: 'Seconds since the kernels started',
    yLabels: {
      utilization_pct: 'Tensor Engine utilization (MFU, % of peak)',
      allowed_pct: 'Allowed rate (% of full rate)',
      tflops_per_neuroncore: 'Throughput per NeuronCore (TFLOP/s)',
    },
    precisions: {
      bf16: 'BF16',
      'fp8-double-row': 'FP8 double-row',
      mxfp8: 'MXFP8',
      mxfp4: 'MXFP4',
    },
    scopeNames: { 'eight-neuroncores': '1 chip', 'one-neuroncore': '1 NeuronCore' },
    legend: (precision: string, scope: string, mean: string) => `${precision} (${scope}): ${mean}`,
    values: {
      utilization_pct: percent,
      allowed_pct: percent,
      tflops_per_neuroncore: (value: number) => `${one(value)} TFLOP/s`,
    },
    references: {
      full: {
        utilization_pct: '100% MFU: the model peak',
        allowed_pct: '100%: throttle level 255 of 255',
      },
      peak: (names: string, value: string) => `${names} peak: ${value} TFLOP/s`,
      window: (from: string) => `1 chip: mean from ${from} s`,
    },
    and: ' and ',
    tooltipTitle: (time: string) => `${time} s`,
    tooltipSubtitle: (precision: string, scope: string, clock: string) =>
      `${precision} · ${scope} · ${clock}`,
    utilizationLabel: 'Utilization (MFU)',
    allowedLabel: 'Allowed rate',
    levelLabel: '降频等级',
    levelValue: (value: string) => `${value} / 255`,
    coreRangeLabel: '八个 NeuronCore 的范围',
    throughputLabel: 'Throughput per NeuronCore',
    meanLabel: (from: string, to: string) => `Mean, ${from} to ${to} s`,
    probeLabel: (start: string) => `Profiler probe at ${start} s`,
    probeSource: (name: string, share: string) => `${name} ${share}`,
    probeSeparator: ' · ',
    flagSettling: '启动后约 1.5 s 内，驱动给出的降频等级仍包含空闲时间。',
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    loading: '正在加载各次运行的时间线…',
    loadError: '各次运行的时间线加载失败。',
    retry: '重试',
    notes: {
      definition:
        'Utilization (MFU) is the share of Tensor Engine clock cycles that stream a matmul column, read from the Trainium3’s own counters. 100% is a model, not a measurement: 2·K·M FLOPs in every clock cycle on every NeuronCore, at the selected clock. The allowed rate is the driver’s throttle level, where 255 is full rate. For burst throughput before any throttle, see ',
      matmulLink: 'Matmul Performance',
      definitionAfter: '.',
      series: (q: Quoted) =>
        `Solid lines are 1 chip: all eight NeuronCores of one Trainium3 running the same kernel for ${q.runSeconds(CHIP)} s. Dashed lines are 1 NeuronCore running alone for ${q.runSeconds('one-neuroncore')} s. A line stops where the profiler probe of its run starts (${q.windowTo(CHIP)} s and ${q.windowTo('one-neuroncore')} s). The value in each legend entry is the mean after the throttle has settled: ${q.windowFrom(CHIP)} to ${q.windowTo(CHIP)} s for 1 chip, ${q.windowFrom('one-neuroncore')} to ${q.windowTo('one-neuroncore')} s for 1 NeuronCore. Click a legend entry to hide or show its series.`,
      finding: {
        '2400mhz': (q: Quoted) =>
          `At 2.4 GHz, 1 NeuronCore running alone is not throttled in any precision: its allowed rate reads ${q.unthrottledAllowed}, the value of a running, unthrottled NeuronCore. With the whole chip running, BF16 keeps ${q.utilization('bf16', CHIP, '2400mhz')}, while FP8 double-row, MXFP4 and MXFP8 are throttled to ${q.utilization('fp8-double-row', CHIP, '2400mhz')}, ${q.utilization('mxfp4', CHIP, '2400mhz')} and ${q.utilization('mxfp8', CHIP, '2400mhz')}.`,
        '2000mhz': (q: QuotedWithRates) =>
          `At 2.0 GHz only MXFP8 on the whole chip is throttled, to ${q.utilization('mxfp8', CHIP, '2000mhz')}. Here 100% is the peak at 2.0 GHz, five sixths of the 2.4 GHz peak, so compare the two clocks in TFLOP/s: MXFP8 on 1 chip delivers ${q.mxfp8Chip['2000mhz']} TFLOP/s per NeuronCore at 2.0 GHz and ${q.mxfp8Chip['2400mhz']} at 2.4 GHz.`,
      },
      cause: (q: Quoted) =>
        `The sysfs record gives no cause for the throttle. A profiler probe of about 2 s on one NeuronCore near the end of each run does: in the ${q.throttledRuns} throttled runs it names power_3 for ${q.powerShareMin} to ${q.powerShareMax} of the probe and temp_0 for at most ${q.tempShareMax}; each point’s tooltip lists the sources of its run. The names are the profiler’s and are read as power and temperature by name. Power and temperature themselves were not measured. This is one Trainium3 of one node; upstream measured a second node that was throttled more in every mode.`,
      article: (q: Quoted) =>
        `The article’s ${q.utilization('mxfp8', CHIP, '2400mhz')} and ${q.utilization('mxfp8', CHIP, '2000mhz')} for MXFP8 are the 1 chip legend values at 2.4 GHz and 2.0 GHz. MXFP4 on 1 chip at 2.4 GHz is ${q.utilization('mxfp4', CHIP, '2400mhz')} in the public data; the article says around 90%.`,
    },
    methodology: (q: Quoted) => [
      '每个 NeuronCore 运行一个 NKI kernel，在设备端循环中连续执行 matmul，stationary tile 固定，M = 128，N = 512：BF16（K = 128）、FP8 double-row（K = 256）、MXFP8 和 MXFP4（K = 512）。先由单个 NeuronCore 独立运行 60 s，再由同一颗 Trainium3 的全部八个 NeuronCore 同时运行 180 s。',
      '2.4 GHz 的运行中，BF16、FP8 double-row 和 MXFP8 取节点的原始状态：当前 profile 无法读取，实测 TensorE 时钟为 2.4 GHz。MXFP4 在另一个会话中测量，并显式设置了 profile 2.4ghz_tpb_1.2ghz_soc。2.0 GHz 的运行使用 2.0ghz_tpb_1.2ghz_soc。profile 工具会同时设置节点上的所有 Neuron 设备，但只有一颗 Trainium3 运行了 kernel。',
      '主机进程每 0.5 s 读取每个 NeuronCore 的两条 sysfs 记录。从 TensorE 计数器得到自上次采样以来用于输出 matmul 列的时钟周期占比（不依赖主机侧计时）以及时钟本身；从驱动的降频统计得到最近约 0.9 s 窗口内的平均等级，满值为 255。计数器的单位是根据测量结果推断的，AWS 没有提供文档。',
      `For 1 chip each point is the mean over the eight NeuronCores of one 0.5 s sweep, and time counts from the first sweep of the run, which is left out because its interval straddles the start. A legend value is the mean of the sweeps from ${q.windowFrom(CHIP)} s to ${q.windowTo(CHIP)} s (${q.samples(CHIP)} samples). For 1 NeuronCore it is the running NeuronCore’s mean from ${q.windowFrom('one-neuroncore')} s to ${q.windowTo('one-neuroncore')} s (${q.samples('one-neuroncore')} samples). Throughput per NeuronCore is the counters’ TFLOP/s summed over the running NeuronCores and divided by their number.`,
      'Twelve seconds before the end of each run core 0 runs one profiled execution. Arming the profiler pauses that core for about a second, the other cores speed up meanwhile, and the probed core’s sysfs level stops updating, so the lines stop at the probe and the legend values use only the time before it. The first sample of a one-NeuronCore run is not drawn either: the kernel started inside that 0.5 s interval, so the sample is partly idle time. Both kinds of sample are in the API and the CSV, flagged probe_active and partial_interval.',
      'The throttle engages 1 to 2 s after the eight NeuronCores start, is deepest at about 15 to 25 s and settles by about 90 s, so the first minute sits below the legend value. Host wall-clock timing over the whole window gives slightly different numbers where the throttle was still settling: 68.7% and 84.3% for MXFP8 instead of 68.6% and 84.5%.',
      `A running, unthrottled NeuronCore reads level 253 of 255 (${q.unthrottledAllowed}), because the level drops to one half for about 20 µs between loop iterations. Measured on one Trainium3 of one trn3n.48xlarge with revision-v2 silicon on 2026-11-24, with Neuron SDK 2.33 and NKI 0.7. Results are not checked against a reference, and the host driver and firmware versions were not recorded.`,
    ],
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

function PowerChart({
  t,
  timeline,
  metric,
  clock,
}: {
  t: Strings;
  timeline: Trainium3Chart;
  metric: PowerMetric;
  clock: PowerClock;
}) {
  const locale = useLocale();
  const theme = useTrainium3Theme();
  const phone = useIsMobileViewport();

  const model = useMemo(() => powerSeries(timeline, metric, clock), [timeline, metric, clock]);
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);
  const value = t.values[metric];

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => ({
        key: entry.key,
        label: t.legend(
          t.precisions[entry.run.precision],
          t.scopeNames[entry.run.scope],
          value(entry.mean),
        ),
        color: trainium3SeriesColor(PRECISION_SLOT[entry.run.precision], theme),
        dash: entry.run.scope === CHIP ? undefined : ONE_NEURONCORE_DASH,
        // Sampled every 0.5 s: markers would cover the line and its dash pattern.
        marker: 'none',
        points: entry.points,
      })),
    [model, theme, t, value],
  );

  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      powerReferences(model, metric).map((reference) => {
        if (reference.kind === 'window')
          return {
            key: reference.key,
            value: reference.value,
            axis: 'x',
            label: t.references.window(seconds(reference.value)),
            series: reference.series,
          };
        if (reference.kind === 'peak')
          return {
            key: reference.key,
            value: reference.value,
            label: t.references.peak(
              reference.precisions!.map((precision) => t.precisions[precision]).join(t.and),
              one(reference.value),
            ),
            series: reference.series,
          };
        return {
          key: reference.key,
          value: reference.value,
          label: t.references.full[metric === 'allowed_pct' ? 'allowed_pct' : 'utilization_pct'],
        };
      }),
    [model, metric, t],
  );

  // A tick every 30 s (every 60 s on a phone) up to the last drawn sample.
  const ticks = useMemo(() => {
    const last = Math.max(...model.flatMap((entry) => entry.points.map((point) => point.x)));
    const step = phone ? 60 : 30;
    return Array.from({ length: Math.floor(last / step) + 1 }, (_, index) => index * step);
  }, [model, phone]);

  // The 2.0 GHz note compares the two clocks in TFLOP/s; those means come with the timelines.
  const rates = useMemo<QuotedRates>(() => {
    const mean = (at: PowerClock) =>
      one(
        powerSeries(timeline, 'tflops_per_neuroncore', at).find(
          (entry) => entry.run.precision === 'mxfp8' && entry.run.scope === CHIP,
        )!.mean,
      );
    return { mxfp8Chip: { '2400mhz': mean('2400mhz'), '2000mhz': mean('2000mhz') } };
  }, [timeline]);

  const tooltip = (point: Trn3Point, drawn: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const cell = (column: string) => trainium3Number(row, column)!;
    const entry: PowerSeries = modelByKey.get(drawn.key)!;
    const { run } = entry;
    const chip = run.scope === CHIP;
    const utilization = { label: t.utilizationLabel, value: percent(cell('utilization_pct')) };
    const allowed = { label: t.allowedLabel, value: percent(cell('allowed_pct')) };
    const throughput = {
      label: t.throughputLabel,
      value: t.values.tflops_per_neuroncore(cell('tflops_per_neuroncore')),
    };
    const rest = {
      utilization_pct: [allowed, throughput],
      allowed_pct: [utilization, throughput],
      tflops_per_neuroncore: [utilization, allowed],
    }[metric];
    // The plotted quantity leads.
    const lead = {
      utilization_pct: utilization,
      allowed_pct: allowed,
      tflops_per_neuroncore: throughput,
    }[metric];
    return {
      title: t.tooltipTitle(cell('time_s').toFixed(1)),
      subtitle: t.tooltipSubtitle(
        t.precisions[run.precision],
        t.scopeNames[run.scope],
        t.clocks[run.clock],
      ),
      metrics: [
        lead,
        ...rest,
        { label: t.levelLabel, value: t.levelValue(level(cell('level_255'))) },
        ...(chip
          ? [
              {
                label: t.coreRangeLabel,
                value: `${percent(cell('utilization_min_pct'))}–${percent(cell('utilization_max_pct'))}`,
              },
            ]
          : []),
        {
          label: t.meanLabel(
            seconds(number(run, 'window_from_s')),
            seconds(number(run, 'window_to_s')),
          ),
          value: value(entry.mean),
        },
        {
          label: t.probeLabel(seconds(number(run, 'window_to_s'))),
          value: run.probe.sources
            .map((source) => t.probeSource(source.source, percent(source.sharePct)))
            .join(t.probeSeparator),
        },
      ],
      summary: row.level_settling === true ? t.flagSettling : undefined,
    };
  };

  return (
    <Trn3LineChart
      key={`${metric}-${clock}`}
      chartId={CHART_ID}
      test={TEST}
      series={series}
      curve="linear"
      x={{ label: t.xLabel, scale: 'linear', tickValues: ticks, tickFormat: String }}
      y={{ label: t.yLabels[metric], scale: 'linear', tickFormat: String }}
      references={references}
      tooltip={tooltip}
      instructions={t.instructions}
      csv={() => ({
        ...powerCsvTable(timeline),
        notes: [t.csvNote, ...POWER_THROTTLING_RESULT.metadata.sources.map((source) => source.url)],
      })}
      caption={
        <div className="md:pr-24">
          <Heading as="h2" level="card">
            {t.titles[metric](t.clocks[clock])}
            <HeadingQualifier>{t.subtitles[clock]}</HeadingQualifier>
          </Heading>
        </div>
      }
      footer={
        <Trn3Footer
          result={POWER_THROTTLING_RESULT}
          notes={[
            <>
              {t.notes.definition}
              <Link
                href={localePath('/ubx/trainium3/matmul-performance', locale)}
                className={sourceLinkClassName}
              >
                {t.notes.matmulLink}
              </Link>
              {t.notes.definitionAfter}
            </>,
            t.notes.series(QUOTED),
            t.notes.finding[clock]({ ...QUOTED, ...rates }),
            t.notes.cause(QUOTED),
            t.notes.article(QUOTED),
          ]}
          methodology={t.methodology(QUOTED)}
        />
      }
    />
  );
}

export function PowerThrottlingContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const [metric, setMetric] = useState<PowerMetric>('utilization_pct');
  const [clock, setClock] = useState<PowerClock>('2400mhz');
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
          <>
            <Trn3Select
              id="trainium3-power-metric"
              label={t.metric}
              tooltip={t.metricTooltip}
              value={metric}
              options={POWER_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
              onChange={setMetric}
              test={TEST}
              control="metric"
            />
            <Trn3Select
              id="trainium3-power-clock"
              label={t.clock}
              tooltip={t.clockTooltip}
              value={clock}
              options={POWER_CLOCKS.map((value) => ({ value, label: t.clocks[value] }))}
              onChange={setClock}
              test={TEST}
              control="clock"
            />
          </>
        }
      />

      {timelines.status === 'ready' ? (
        <PowerChart t={t} timeline={timelines.chart} metric={metric} clock={clock} />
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
