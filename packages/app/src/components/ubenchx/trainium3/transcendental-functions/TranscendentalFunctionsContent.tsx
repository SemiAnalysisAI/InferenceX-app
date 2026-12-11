'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useIsMobileViewport } from '@/hooks/useMediaQuery';
import { useLocale } from '@/lib/i18n/use-locale';

import { UbenchxHub } from '../../UbenchxHub';
import { formatBytes } from '../../ubenchx-transform';
import { trainium3Number } from '../dataset';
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
import { TRANSCENDENTAL_FUNCTIONS_RESULT, activationAgreement, transcendentalFit } from './result';
import {
  TRANSCENDENTAL_METRICS,
  transcendentalCsvTable,
  transcendentalReferences,
  transcendentalSeries,
  type TranscendentalCurve,
  type TranscendentalMetric,
} from './view-model';

const TEST = 'transcendental-functions';
const CHART_ID = 'trainium3-transcendental-functions';

type Engine = 'vector' | 'scalar';
type Dtype = 'fp32' | 'bf16';
type ReferenceKey = 'vector_bf16_width' | 'vector_fp32_width' | 'scalar_fp32_width';

/**
 * A curve keeps its colour on every Y-axis. Two pairs of curves lie on top of each other over part
 * of the range: VectorE with BF16 input on VectorE with FP32 input up to fdim 64, and the
 * activation functions on ScalarE softmax exp. The second curve of each pair is dashed with open
 * markers and drawn after its partner, so both stay visible.
 */
const CURVE_STYLE: Record<TranscendentalCurve, { slot: number; overlay: boolean }> = {
  vector_fp32: { slot: 0, overlay: false },
  vector_bf16: { slot: 2, overlay: true },
  scalar_fp32: { slot: 1, overlay: false },
  activations: { slot: 6, overlay: true },
};
const OVERLAY_DASH = '6 4';

// Engine and precision names are identifiers and read the same in both languages.
const ENGINES: Record<Engine, string> = { vector: 'VectorE', scalar: 'ScalarE' };
const DTYPES: Record<Dtype, string> = { fp32: 'FP32', bf16: 'BF16' };

const count = (value: number) => value.toLocaleString('en-US');
const fixed = (value: number, digits: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** A rate to three significant figures: whole numbers from 100, one decimal below. */
const rate = (value: number) => fixed(value, value >= 100 ? 0 : 1);
/** A difference in cycles with its sign; anything that rounds to zero prints as 0.0. */
const signedCycles = (value: number) =>
  Math.abs(value) < 0.05 ? '0.0' : `${value > 0 ? '+' : '-'}${fixed(Math.abs(value), 1)}`;

/** The fixed overhead of upstream's linear fit of one series, to 0.1 cycle. */
const fitOverhead = (chart: string, series: string) =>
  fixed(trainium3Number(transcendentalFit(chart, series), 'overhead_cycles')!, 1);

const STRINGS = {
  en: {
    aria: 'Trainium3 transcendental functions chart: softmax exp and activation functions by instruction width',
    metric: 'Y-axis',
    metricTooltip:
      'Elements per cycle: the input elements all 128 partitions of the engine process per clock cycle. Data-path utilization: elements per cycle as a percentage of the modelled data-path width of the engine for that input precision. Cycles per instruction: the start-to-start interval between consecutive instructions, not the duration of one instruction.',
    metrics: {
      throughput_elements_per_cycle: 'Elements per cycle',
      datapath_utilization_pct: 'Data-path utilization',
      interval_cycles: 'Cycles per instruction',
    },
    titles: {
      throughput_elements_per_cycle:
        'Transcendental function throughput on VectorE and ScalarE: 1 NeuronCore',
      datapath_utilization_pct:
        'Data-path utilization of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
      interval_cycles:
        'Cycles per instruction of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
    },
    subtitle:
      'Trainium3 silicon revision v2 · Neuron SDK 2.33 image, NKI 0.7 · LNC=1, 128 partitions · softmax exp on trn3n.48xlarge 2026-11-24, activation functions on trn3.48xlarge 2026-11-06',
    xLabel: 'fdim (elements per partition per instruction)',
    yLabels: {
      throughput_elements_per_cycle: 'Elements per cycle (all 128 partitions)',
      datapath_utilization_pct: 'Data-path utilization (%)',
      interval_cycles: 'Cycles per instruction (start to start)',
    },
    curves: {
      vector_fp32: 'Softmax exp, VectorE (FP32 in)',
      vector_bf16: 'Softmax exp, VectorE (BF16 in)',
      scalar_fp32: 'Softmax exp, ScalarE (FP32 in)',
      activations: 'Activations, ScalarE (FP32 in)',
    },
    references: {
      vector_bf16_width: (width: string) => `VectorE BF16 width (model): ${width}/cycle`,
      vector_fp32_width: (width: string) => `VectorE FP32 width (model): ${width}/cycle`,
      scalar_fp32_width: (width: string) => `ScalarE FP32 width (model): ${width}/cycle`,
    },
    referenceUtilization: '100%: the modelled data-path width',
    pointTitle: (curve: string, fdim: string) => `${curve} · fdim ${fdim}`,
    activationCall: 'ScalarE nisa.activation · silu, sigmoid, rsqrt, softplus, sqrt, tanh',
    utilization: (width: string) => `Data-path utilization (of ${width} elements/cycle)`,
    sixRange: 'Lowest to highest of the six functions',
    summary: (executions: string, range: string, instance: string, date: string) =>
      `Median of ${executions} profiled executions (range ${range} cycles) · ${instance} · ${date}`,
    summaryMean: (executions: string, instance: string, date: string) =>
      `Mean of six functions, each the median of ${executions} profiled executions · ${instance} · ${date}`,
    units: { elementsPerCycle: 'elements/cycle', cycles: 'cycles', elements: 'elements' },
    throughput: (perPartition: string) =>
      `All 128 partitions · ${perPartition} per partition (lane)`,
    interval: 'Cycles per instruction (start to start)',
    intervalTime: 'Start-to-start interval, on-device',
    tile: (shape: string, gbps: string) => `Input tile ${shape} · ${gbps} GB/s`,
    fitResidual: (overhead: string, slope: string, minimum: string) =>
      `Measured minus linear fit ${overhead} + ${slope} × fdim (fitted over fdim ≥ ${minimum})`,
    fitResidualExtrapolated: (overhead: string, slope: string, minimum: string) =>
      `Measured minus linear fit ${overhead} + ${slope} × fdim (extrapolated below fdim ${minimum})`,
    agreementExact: 'The six functions measure the same interval at this fdim.',
    agreementWithin: (cycles: string) =>
      `The six functions differ by at most ${cycles} cycles at this fdim.`,
    instructions: 'Scroll to zoom, drag to pan, click a point to pin its values',
    notes: {
      definition:
        'Each point is the start-to-start interval between consecutive instructions in a burst of 1,024; each instruction reads one [128, fdim] tile from SBUF and writes one back. Elements per cycle counts the input elements of all 128 partitions (lanes) of the engine. Time is measured on the device and converted to cycles at the engine clock recorded in each trace: 1.2 GHz for both VectorE and ScalarE.',
      reference: {
        throughput_elements_per_cycle:
          'The dotted lines are each curve’s data-path width, a model and not a measurement: 256 (VectorE) and 128 (ScalarE) FP32 elements per cycle from the Trainium3 architecture guide, and 512 for BF16 on VectorE, taken as the same 1,024 bytes per cycle.',
        datapath_utilization_pct:
          'Data-path utilization divides each curve by its own data-path width, a model and not a measurement: 256 (VectorE) and 128 (ScalarE) FP32 elements per cycle from the Trainium3 architecture guide, and 512 for BF16 on VectorE, taken as the same 1,024 bytes per cycle. The dotted line marks 100%.',
      },
      findings: (softmaxOverhead: string, activationOverhead: string) =>
        `VectorE holds a floor of about 56 cycles per instruction up to fdim 64 with FP32 input and up to fdim 128 with BF16 input, so BF16 input is no faster up to fdim 64. ScalarE shows no floor at any measured size: by the fit, softmax exp costs fdim + ${softmaxOverhead} cycles and an activation function fdim + ${activationOverhead} cycles, down to fdim 8.`,
      drawn:
        'The activation curve is the mean of silu, sigmoid, rsqrt, softplus, sqrt and tanh, which agree within 0.002 cycles per instruction. The three softmax exp curves are one run on trn3n.48xlarge, the only run with BF16 input; an earlier FP32-only run on trn3.48xlarge agrees with it within 1 cycle and is in the CSV export, not on the graph. Not in the public data: gelu, any function on the GpSimd engine, and ScalarE with BF16 input. Operands are already in SBUF, so these are engine issue rates, not memory-bound throughput.',
    },
    methodology: [
      'Each kernel is one burst of 1,024 back-to-back instructions on one engine of a single NeuronCore (LNC=1). Every instruction reads one [128, fdim] tile from SBUF and writes one [128, fdim] tile to SBUF, so no HBM traffic is inside the burst: these are engine issue rates, not memory-bound throughput. fdim, the elements per partition per instruction, sweeps 8 to 4,096 in powers of two.',
      'The softmax kernels compute exp(x − row max) and accumulate the row sum in the same instruction, with nisa.exponential on the Vector Engine (VectorE) and nisa.activation(nl.exp) on the Scalar Engine (ScalarE); the row max and the row sum stay FP32. The activation kernels run nisa.activation with silu, sigmoid, rsqrt, softplus, sqrt or tanh on ScalarE, with FP32 input and no scale, bias or reduction; silu writes BF16 and the other five write FP32.',
      'Time comes from the on-device neuron-explorer profile, not from the host. Cycles per instruction is the start-to-start interval between consecutive instructions, (last start − first start) / 1,023, multiplied by the engine clock recorded in the trace: 1.2 GHz for both engines. It is an initiation interval, not the duration of one instruction. Elements per cycle is 128 × fdim input elements divided by that interval, for all 128 partitions of the engine.',
      'Each point is the median of three profiled executions, the 4th, 8th and 12th of 12. The three differ by at most 0.023 cycles, so no error bars are drawn. The ScalarE bursts hold one extra ScalarE instruction inside the timed window; the VectorE bursts hold none.',
      'The dotted lines are a model of each engine’s data-path width: 128 elements per cycle on ScalarE and 256 on VectorE for FP32, from the Trainium3 architecture guide, and 512 for BF16 on VectorE, taken as the same 1,024 bytes per cycle. The linear fit in the tooltip is the upstream report’s model, cycles = fixed overhead + fdim × cycles per element, fitted by least squares over fdim ≥ 256 (fdim ≥ 512 for the BF16 comparison); below that range it is an extrapolation. Its slopes are 1.000 cycle per element on ScalarE, 0.500 on VectorE with FP32 input and 0.250 with BF16 input: 1, 2 and 4 elements per partition per cycle.',
      'FP32 softmax exp and the activation functions were measured on a trn3.48xlarge on 2026-11-06, and the BF16 comparison on a trn3n.48xlarge on 2026-11-24, both on NeuronCore 0 of revision-v2 silicon. The FP32 kernels repeated in the second run agree within 0.003 cycles on ScalarE and are 1.0 cycle faster on VectorE from fdim 256. Not measured: gelu, any function on the GpSimd engine, ScalarE with BF16 input, and activation functions on VectorE.',
      'Inputs are constant tiles and results are not checked against a numerical reference. Upstream runs these kernels in its Neuron SDK 2.33 container image with NKI 0.7; the host driver, compiler, runtime and profiler versions of the two runs were not recorded, and chip-to-chip variation was not measured.',
    ],
    csvNote: 'Trainium3 transcendental functions: softmax exp and activation functions',
  },
  zh: {
    aria: 'Trainium3 超越函数图表：不同指令宽度下的 softmax exp 与激活函数',
    metric: 'Y 轴',
    // zh pending: English placeholders below until the final translation pass.
    metricTooltip:
      'Elements per cycle: the input elements all 128 partitions of the engine process per clock cycle. Data-path utilization: elements per cycle as a percentage of the modelled data-path width of the engine for that input precision. Cycles per instruction: the start-to-start interval between consecutive instructions, not the duration of one instruction.',
    metrics: {
      throughput_elements_per_cycle: 'Elements per cycle',
      datapath_utilization_pct: 'Data-path utilization',
      interval_cycles: 'Cycles per instruction',
    },
    titles: {
      throughput_elements_per_cycle:
        'Transcendental function throughput on VectorE and ScalarE: 1 NeuronCore',
      datapath_utilization_pct:
        'Data-path utilization of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
      interval_cycles:
        'Cycles per instruction of transcendental functions on VectorE and ScalarE: 1 NeuronCore',
    },
    subtitle:
      'Trainium3 silicon revision v2 · Neuron SDK 2.33 image, NKI 0.7 · LNC=1, 128 partitions · softmax exp on trn3n.48xlarge 2026-11-24, activation functions on trn3.48xlarge 2026-11-06',
    xLabel: 'fdim (elements per partition per instruction)',
    yLabels: {
      throughput_elements_per_cycle: 'Elements per cycle (all 128 partitions)',
      datapath_utilization_pct: 'Data-path utilization (%)',
      interval_cycles: 'Cycles per instruction (start to start)',
    },
    curves: {
      vector_fp32: 'Softmax exp, VectorE (FP32 in)',
      vector_bf16: 'Softmax exp, VectorE (BF16 in)',
      scalar_fp32: 'Softmax exp, ScalarE (FP32 in)',
      activations: 'Activations, ScalarE (FP32 in)',
    },
    references: {
      vector_bf16_width: (width: string) => `VectorE BF16 width (model): ${width}/cycle`,
      vector_fp32_width: (width: string) => `VectorE FP32 width (model): ${width}/cycle`,
      scalar_fp32_width: (width: string) => `ScalarE FP32 width (model): ${width}/cycle`,
    },
    referenceUtilization: '100%: the modelled data-path width',
    pointTitle: (curve: string, fdim: string) => `${curve} · fdim ${fdim}`,
    activationCall: 'ScalarE nisa.activation · silu, sigmoid, rsqrt, softplus, sqrt, tanh',
    utilization: (width: string) => `Data-path utilization (of ${width} elements/cycle)`,
    sixRange: 'Lowest to highest of the six functions',
    summary: (executions: string, range: string, instance: string, date: string) =>
      `Median of ${executions} profiled executions (range ${range} cycles) · ${instance} · ${date}`,
    summaryMean: (executions: string, instance: string, date: string) =>
      `Mean of six functions, each the median of ${executions} profiled executions · ${instance} · ${date}`,
    units: { elementsPerCycle: '元素/周期', cycles: '个周期', elements: '个元素' },
    throughput: (perPartition: string) =>
      `全部 128 个 partition · 每个 partition（lane）${perPartition}`,
    interval: '每条指令的周期数（相邻指令开始时刻的间隔）',
    intervalTime: '相邻指令开始时刻的间隔（设备端计时）',
    tile: (shape: string, gbps: string) => `输入 tile ${shape} · ${gbps} GB/s`,
    fitResidual: (overhead: string, slope: string, minimum: string) =>
      `实测值减线性拟合值 ${overhead} + ${slope} × fdim（拟合范围 fdim ≥ ${minimum}）`,
    fitResidualExtrapolated: (overhead: string, slope: string, minimum: string) =>
      `实测值减线性拟合值 ${overhead} + ${slope} × fdim（低于 fdim ${minimum}，属于外推）`,
    agreementExact: '在该 fdim 下，六个函数测得的间隔完全相同。',
    agreementWithin: (cycles: string) => `在该 fdim 下，六个函数之间最多相差 ${cycles} 个周期。`,
    instructions: '滚动缩放，拖动平移，点击数据点可固定其数值',
    notes: {
      definition:
        '每个数据点是一组 1,024 条连续指令中相邻两条指令开始时刻的间隔；每条指令从 SBUF 读入一个 [128, fdim] 的 tile，再写回一个同样形状的 tile。每周期元素数统计的是引擎全部 128 个 partition（即 lane）处理的输入元素。时间在设备端测得，并按每份 trace 中记录的引擎时钟换算为周期数：VectorE 与 ScalarE 均为 1.2 GHz。',
      // zh pending: English placeholders below until the final translation pass.
      reference: {
        throughput_elements_per_cycle:
          'The dotted lines are each curve’s data-path width, a model and not a measurement: 256 (VectorE) and 128 (ScalarE) FP32 elements per cycle from the Trainium3 architecture guide, and 512 for BF16 on VectorE, taken as the same 1,024 bytes per cycle.',
        datapath_utilization_pct:
          'Data-path utilization divides each curve by its own data-path width, a model and not a measurement: 256 (VectorE) and 128 (ScalarE) FP32 elements per cycle from the Trainium3 architecture guide, and 512 for BF16 on VectorE, taken as the same 1,024 bytes per cycle. The dotted line marks 100%.',
      },
      findings: (softmaxOverhead: string, activationOverhead: string) =>
        `VectorE holds a floor of about 56 cycles per instruction up to fdim 64 with FP32 input and up to fdim 128 with BF16 input, so BF16 input is no faster up to fdim 64. ScalarE shows no floor at any measured size: by the fit, softmax exp costs fdim + ${softmaxOverhead} cycles and an activation function fdim + ${activationOverhead} cycles, down to fdim 8.`,
      drawn:
        'The activation curve is the mean of silu, sigmoid, rsqrt, softplus, sqrt and tanh, which agree within 0.002 cycles per instruction. The three softmax exp curves are one run on trn3n.48xlarge, the only run with BF16 input; an earlier FP32-only run on trn3.48xlarge agrees with it within 1 cycle and is in the CSV export, not on the graph. Not in the public data: gelu, any function on the GpSimd engine, and ScalarE with BF16 input. Operands are already in SBUF, so these are engine issue rates, not memory-bound throughput.',
    },
    methodology: [
      '每个 kernel 在单个 NeuronCore（LNC=1）的一个引擎上连续发出 1,024 条指令。每条指令从 SBUF 读入一个 [128, fdim] 的 tile，并向 SBUF 写回一个 [128, fdim] 的 tile；这组指令执行期间不访问 HBM，因此测得的是引擎的指令发射速率，而不是受内存限制的吞吐量。fdim 是每条指令在每个 partition 上处理的元素数，按 2 的幂从 8 取到 4,096。',
      'Softmax kernel 在同一条指令内计算 exp(x − 行最大值) 并累加行和：Vector Engine（VectorE）使用 nisa.exponential，Scalar Engine（ScalarE）使用 nisa.activation(nl.exp)；行最大值与行和始终为 FP32。激活函数 kernel 在 ScalarE 上以 FP32 输入运行 nisa.activation，函数为 silu、sigmoid、rsqrt、softplus、sqrt 或 tanh，不带 scale、bias 或 reduction；silu 输出 BF16，其余五个输出 FP32。',
      '时间取自设备端的 neuron-explorer profile，而不是主机侧计时。每条指令的周期数等于相邻指令开始时刻的间隔，即（最后一条的开始时刻 − 第一条的开始时刻）/ 1,023，再乘以 trace 中记录的引擎时钟频率：两个引擎均为 1.2 GHz。它是启动间隔（initiation interval），不是单条指令的执行时长。每周期元素数等于 128 × fdim 个输入元素除以该间隔，覆盖引擎的全部 128 个 partition。',
      '每个数据点是三次被采样执行（12 次执行中的第 4、8、12 次）的中位数。三次之间最多相差 0.023 个周期，因此不绘制误差线。ScalarE 的计时窗口内多出一条 ScalarE 指令，VectorE 的计时窗口内没有额外指令。',
      '水平虚线是各引擎数据通路宽度的模型值：FP32 下 ScalarE 为每周期 128 个元素、VectorE 为 256 个，取自 Trainium3 架构指南；VectorE 的 BF16 宽度按同样的每周期 1,024 字节折算为 512 个。提示框中的线性拟合沿用上游报告的模型，即周期数 = 固定开销 + fdim × 每个元素的周期数，对 fdim ≥ 256（BF16 对比图为 fdim ≥ 512）的数据点做最小二乘拟合；低于该范围时拟合值属于外推。拟合斜率在 ScalarE 上为每个元素 1.000 个周期，在 VectorE 上 FP32 输入为 0.500、BF16 输入为 0.250，即每个 partition 每周期处理 1、2、4 个元素。',
      'FP32 输入的 softmax exp 和激活函数于 2026-11-06 在 trn3.48xlarge 上测量，BF16 对比于 2026-11-24 在 trn3n.48xlarge 上测量，两次均使用修订版 v2 硅片的 NeuronCore 0。第二次测量中重复的 FP32 kernel 在 ScalarE 上与第一次相差不超过 0.003 个周期，在 VectorE 上从 fdim 256 起快 1.0 个周期。未测量的项目包括：gelu、任何在 GpSimd 引擎上运行的函数、BF16 输入下的 ScalarE，以及 VectorE 上的激活函数。',
      '输入是常数 tile，计算结果没有与数值参考结果比对。上游在其 Neuron SDK 2.33 容器镜像（NKI 0.7）中运行这些 kernel；两次测量所用的主机驱动、编译器、运行时和 profiler 版本均未记录，也没有测量不同芯片之间的差异。',
    ],
    // zh pending: English placeholder until the final translation pass.
    csvNote: 'Trainium3 transcendental functions: softmax exp and activation functions',
  },
} as const;

export function TranscendentalFunctionsContent() {
  const locale = useLocale();
  const t = STRINGS[locale];
  const theme = useTrainium3Theme();
  const mobile = useIsMobileViewport();
  const [metric, setMetric] = useState<TranscendentalMetric>('throughput_elements_per_cycle');

  const model = useMemo(
    () => transcendentalSeries(TRANSCENDENTAL_FUNCTIONS_RESULT, metric),
    [metric],
  );
  const modelByKey = useMemo(() => new Map(model.map((entry) => [entry.key, entry])), [model]);

  const series = useMemo<Trn3Series[]>(
    () =>
      model.map((entry) => {
        const { slot, overlay } = CURVE_STYLE[entry.curve];
        return {
          key: entry.key,
          label: t.curves[entry.curve],
          color: trainium3SeriesColor(slot, theme),
          dash: overlay ? OVERLAY_DASH : undefined,
          marker: overlay ? 'open' : undefined,
          points: entry.points,
        };
      }),
    [model, theme, t],
  );

  // Ten tick labels do not fit a phone's width, so a narrow chart labels every other size.
  const ticks = useMemo(() => {
    const fdims = model[0].points.map((point) => point.x);
    return mobile ? fdims.filter((_, index) => index % 2 === 0) : fdims;
  }, [model, mobile]);

  // Widths are a model: one dotted line per width for the curves that have it, or one line at 100%.
  const references = useMemo<Trn3ReferenceLine[]>(
    () =>
      transcendentalReferences(TRANSCENDENTAL_FUNCTIONS_RESULT, metric).map((reference) => ({
        key: reference.key,
        value: reference.value,
        label: reference.series
          ? t.references[reference.key as ReferenceKey](count(reference.value))
          : t.referenceUtilization,
        // The curves reach their widths at the right edge, so the labels sit at the left.
        labelAnchor: 'start',
        series: reference.series,
      })),
    [metric, t],
  );

  const tooltip = (point: Trn3Point, entry: Trn3Series): Trn3TooltipContent => {
    const { row } = point;
    const number = (column: string) => trainium3Number(row, column)!;
    const { curve, chart, series: seriesKey, dimensions } = modelByKey.get(entry.key)!;
    const shared = [
      {
        label: t.throughput(fixed(number('lane_elements_per_cycle'), 3)),
        value: `${fixed(number('throughput_elements_per_cycle'), 1)} ${t.units.elementsPerCycle}`,
      },
      {
        label: t.utilization(count(number('datapath_width_elements_per_cycle'))),
        value: `${fixed(number('datapath_utilization_pct'), 1)}%`,
      },
      { label: t.interval, value: `${fixed(number('interval_cycles'), 1)} ${t.units.cycles}` },
      { label: t.intervalTime, value: `${fixed(number('interval_ns'), 1)} ns` },
      {
        label: t.tile(
          `[${count(number('partitions'))}, ${count(point.x)}]`,
          rate(number('input_gbps')),
        ),
        value: `${count(number('tile_elements'))} ${t.units.elements} · ${formatBytes(number('input_bytes'))}`,
      },
    ];
    const title = t.pointTitle(t.curves[curve], count(point.x));

    if (curve === 'activations') {
      const spread = trainium3Number(activationAgreement(point.x), 'interval_spread_cycles')!;
      return {
        title,
        subtitle: `${t.activationCall} · ${DTYPES[dimensions.input_dtype as Dtype]}`,
        metrics: [
          ...shared,
          {
            label: t.sixRange,
            value: `${fixed(number('interval_lowest_cycles'), 3)}–${fixed(number('interval_highest_cycles'), 3)} ${t.units.cycles}`,
          },
        ],
        summary: `${t.summaryMean(count(number('executions')), dimensions.instance, dimensions.run_date)} · ${
          spread === 0 ? t.agreementExact : t.agreementWithin(fixed(spread, 4))
        }`,
      };
    }

    const fit = transcendentalFit(chart, seriesKey);
    const fitText = [
      fixed(trainium3Number(fit, 'overhead_cycles')!, 1),
      fixed(trainium3Number(fit, 'slope_cycles_per_element')!, 3),
      count(trainium3Number(fit, 'fit_min_fdim')!),
    ] as const;
    return {
      title,
      subtitle: `${ENGINES[dimensions.engine as Engine]} ${dimensions.nki_call} · ${
        DTYPES[dimensions.input_dtype as Dtype]
      } → ${DTYPES[dimensions.output_dtype as Dtype]}`,
      metrics: [
        ...shared,
        {
          label: row.fit_extrapolated
            ? t.fitResidualExtrapolated(...fitText)
            : t.fitResidual(...fitText),
          value: `${signedCycles(number('fit_residual_cycles'))} ${t.units.cycles}`,
        },
      ],
      summary: t.summary(
        count(number('executions')),
        `${fixed(number('interval_min_cycles'), 2)}–${fixed(number('interval_max_cycles'), 2)}`,
        dimensions.instance,
        dimensions.run_date,
      ),
    };
  };

  const findings = t.notes.findings(
    fitOverhead('softmax-bf16', 'exp_scalar_softmax'),
    fitOverhead('activations', 'act_silu'),
  );

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="trainium3"
        current={TEST}
        chartControls={
          <Trn3Select
            id="trainium3-transcendental-metric"
            label={t.metric}
            tooltip={t.metricTooltip}
            value={metric}
            options={TRANSCENDENTAL_METRICS.map((value) => ({ value, label: t.metrics[value] }))}
            onChange={setMetric}
            test={TEST}
            control="metric"
          />
        }
      />

      <Trn3LineChart
        key={metric}
        chartId={CHART_ID}
        test={TEST}
        series={series}
        curve="linear"
        x={{ label: t.xLabel, scale: 'log', tickValues: ticks, tickFormat: count }}
        y={{
          label: t.yLabels[metric],
          scale: metric === 'interval_cycles' ? 'log' : 'linear',
          tickFormat: count,
        }}
        references={references}
        tooltip={tooltip}
        instructions={t.instructions}
        csv={() => ({
          ...transcendentalCsvTable(TRANSCENDENTAL_FUNCTIONS_RESULT),
          notes: [
            t.csvNote,
            ...TRANSCENDENTAL_FUNCTIONS_RESULT.metadata.sources.map((source) => source.url),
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
        footer={
          <Trn3Footer
            result={TRANSCENDENTAL_FUNCTIONS_RESULT}
            notes={[
              t.notes.definition,
              // The cycles axis carries no reference line, so its note does not describe one.
              metric === 'interval_cycles' ? findings : `${t.notes.reference[metric]} ${findings}`,
              t.notes.drawn,
            ]}
            methodology={t.methodology}
          />
        }
      />
    </div>
  );
}
