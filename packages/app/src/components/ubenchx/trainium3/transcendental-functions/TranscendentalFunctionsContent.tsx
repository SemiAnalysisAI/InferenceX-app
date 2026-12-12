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
const CURVE_STYLE: Record<TranscendentalCurve, { slot: number; overlay: boolean; engine: Engine }> =
  {
    vector_fp32: { slot: 0, overlay: false, engine: 'vector' },
    vector_bf16: { slot: 2, overlay: true, engine: 'vector' },
    scalar_fp32: { slot: 1, overlay: false, engine: 'scalar' },
    activations: { slot: 6, overlay: true, engine: 'scalar' },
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
    legendCurves: {
      vector_fp32: 'Softmax exp (FP32 in)',
      vector_bf16: 'Softmax exp (BF16 in)',
      scalar_fp32: 'Softmax exp (FP32 in)',
      activations: 'Activations (FP32 in)',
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
    legendCurves: {
      vector_fp32: 'Softmax exp (FP32 in)',
      vector_bf16: 'Softmax exp (BF16 in)',
      scalar_fp32: 'Softmax exp (FP32 in)',
      activations: 'Activations (FP32 in)',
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
        const { slot, overlay, engine } = CURVE_STYLE[entry.curve];
        return {
          key: entry.key,
          // The engine is the heading of the curve's group in the legend.
          label: t.legendCurves[entry.curve],
          section: ENGINES[engine],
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
        footer={<Trn3Footer result={TRANSCENDENTAL_FUNCTIONS_RESULT} />}
      />
    </div>
  );
}
