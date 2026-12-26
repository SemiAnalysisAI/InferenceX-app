'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { UbenchxHub } from '../../UbenchxHub';
import {
  powerRooflinePct,
  powerSeries,
  RUBIN_POWER_THROTTLING_RESULT,
  type PowerFormat,
  type PowerThrottlingSeries,
} from './result';
import { piecewiseLogAxis } from './time-axis';

const TEST = 'power-throttling';
const CHART = 'rubin-power-throttling';

/** The names of the element formats. They are the same in both languages. */
const FORMAT_NAME: Record<PowerFormat, string> = {
  tf32: 'TF32',
  bf16: 'BF16',
  fp16: 'FP16',
  'fp8-k32': 'FP8 E4M3',
  'fp6-k32': 'FP6 E2M3',
  'fp8-k64': 'FP8 E4M3',
  'mxfp8-k64': 'MXFP8',
  'nvfp4-k64': 'NVFP4',
  'nvfp4-k128': 'NVFP4',
  'mxfp4-k128': 'MXFP4',
};
const formatLabel = (series: PowerThrottlingSeries) =>
  `${FORMAT_NAME[series.format]} (K=${series.k})`;

/**
 * A palette slot per element format. FP8 E4M3 and NVFP4 ran at two K each: both K share the
 * format's colour, and the smaller K is dashed.
 */
const SLOT: Record<PowerFormat, number> = {
  bf16: 0,
  'fp8-k32': 1,
  'fp8-k64': 1,
  'mxfp8-k64': 2,
  'mxfp4-k128': 3,
  fp16: 4,
  'fp6-k32': 5,
  'nvfp4-k64': 6,
  'nvfp4-k128': 6,
  tf32: 7,
};
const DASHED: ReadonlySet<PowerFormat> = new Set<PowerFormat>(['fp8-k32', 'nvfp4-k64']);

/**
 * The time axis: the first 10 s of the load, log base 10 in two pieces joined at 0.1 s, which
 * sits at the middle. The first 100 ms, where the cap cuts in, takes the left half; the two
 * decades after it share the right half. The lines are flat after 10 s: those points stay in
 * the API.
 */
const AXIS_START_S = 0.01;
const AXIS_MIDDLE_S = 0.1;
const AXIS_END_S = 10;
const TIME_AXIS = piecewiseLogAxis({
  from: AXIS_START_S,
  breakpoint: AXIS_MIDDLE_S,
  to: AXIS_END_S,
  split: 0.5,
});
/** Room beside the first and the last point, as a share of the axis. */
const AXIS_PAD = 0.02;
/**
 * Decade and half-decade ticks, the ones a narrow plot must keep first: the middle and the two
 * ends, then the other decade, then the half decades.
 */
const TIME_TICKS = [AXIS_MIDDLE_S, AXIS_START_S, AXIS_END_S, 1, 0.03, 0.3, 3];
/** Pixels a time label needs. */
const TIME_TICK_SPACING = 44;

/**
 * The ticks that fit on the drawn axis, as positions. A tick is kept when it is clear of the
 * ones before it in the list.
 */
function timeTicks(scale: { (position: number): number; range: () => number[] }): number[] {
  const [left, right] = scale.range().toSorted((a, b) => a - b);
  const kept: { position: number; at: number }[] = [];
  for (const time of TIME_TICKS) {
    const position = TIME_AXIS.position(time);
    const at = scale(position);
    // A zoom moves ticks out of the plot; those must not crowd out the ones in it.
    if (at < left - 0.5 || at > right + 0.5) continue;
    if (kept.every((tick) => Math.abs(tick.at - at) >= TIME_TICK_SPACING))
      kept.push({ position, at });
  }
  return kept.map((tick) => tick.position).toSorted((a, b) => a - b);
}
/** The label of a tick: its time, without the rounding error of the way there and back. */
const tickLabel = (position: number) => String(Number(TIME_AXIS.invert(position).toPrecision(3)));

const count = (value: number) => Math.round(value).toLocaleString('en-US');
const percent = (value: number) => `${value.toFixed(1)}%`;
/** A time with the digits of its window: 10 ms, 100 ms or 1 s. */
const seconds = (value: number, windowSeconds: number) =>
  value.toFixed(Math.max(0, Math.round(-Math.log10(windowSeconds))));

const EN = {
  aria: 'Rubin power throttling chart: tensor core throughput per GPU against the time since the load started, one line per element format',
  title: 'tcgen05.mma throughput over time under the power cap',
  subtitle: (sms: number, gpus: number, limit: string) =>
    `VR NVL72 · MMA loop on all ${sms} SMs, random operands · ${gpus} GPUs loaded at once, mean of the ${gpus} · ${limit} W power limit per GPU · preliminary: one tray, one night`,
  xLabel: 'Time since the load started (s)',
  yLabel: 'TFLOP/s per GPU',
  // Short enough for half of a phone's plot: the rule it names stands on the 0.1 s tick.
  join: 'Time scale changes',
  tooltip: {
    window: (from: string, to: string) => `${from} to ${to} s`,
    mean: (gpus: number) => `TFLOP/s per GPU, mean of ${gpus}`,
    range: 'Lowest to highest GPU',
    rangeValue: (min: string, max: string) => `${min} to ${max}`,
    ofRoofline: (roofline: string) => `Of the dense roofline, ${roofline} TFLOP/s`,
    sustained: (span: number, load: number) => `Sustained, last ${span} s of ${load} s`,
    sustainedValue: (tflops: string, share: string) => `${tflops} TFLOP/s · ${share}`,
    clockPower: 'Sustained SM clock and board power',
    clockPowerValue: (mhz: string, watts: string) => `${mhz} MHz · ${watts} W`,
  },
  csvNote:
    'Rubin tcgen05.mma throughput over time under the software power cap, mean of 4 GPUs loaded at once, first 10 s of a 180 s load',
};

const ZH: typeof EN = {
  aria: 'Rubin 功耗降频图表：单 GPU 张量核心吞吐量随负载开始后时间的变化，每种元素格式一条线',
  title: '功耗上限下 tcgen05.mma 吞吐量随时间的变化',
  subtitle: (sms: number, gpus: number, limit: string) =>
    `VR NVL72 · 全部 ${sms} 个 SM 运行 MMA 循环，操作数为随机值 · ${gpus} 个 GPU 同时加载，取 ${gpus} 个 GPU 的平均值 · 单 GPU 功耗上限 ${limit} W · 初步结果：单个 tray、单晚测试`,
  xLabel: '负载开始后的时间（s）',
  yLabel: '单 GPU TFLOP/s',
  join: '时间轴比例改变',
  tooltip: {
    window: (from: string, to: string) => `${from} 至 ${to} s`,
    mean: (gpus: number) => `单 GPU TFLOP/s，${gpus} 个 GPU 的平均值`,
    range: '最低与最高的 GPU',
    rangeValue: (min: string, max: string) => `${min} 至 ${max}`,
    ofRoofline: (roofline: string) => `占稠密 roofline（${roofline} TFLOP/s）的比例`,
    sustained: (span: number, load: number) => `持续吞吐量（${load} s 中的最后 ${span} s）`,
    sustainedValue: (tflops: string, share: string) => `${tflops} TFLOP/s · ${share}`,
    clockPower: '持续阶段的 SM 时钟与板级功耗',
    clockPowerValue: (mhz: string, watts: string) => `${mhz} MHz · ${watts} W`,
  },
  csvNote:
    'Rubin tcgen05.mma 在软件功耗上限下吞吐量随时间的变化，4 个 GPU 同时加载时的平均值，180 s 负载的前 10 s',
};

const STRINGS = { en: EN, zh: ZH } as const;

/** The Rubin Power Throttling page. It draws the result the read-only API serves. */
export function PowerThrottlingContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const { sms, gpus, boardPowerLimitW, loadSeconds, sustainedSeconds, powerThrottling } =
    RUBIN_POWER_THROTTLING_RESULT;

  // The legend lists the formats as their lines end, the highest sustained throughput first.
  const series = useMemo<Trn3Series[]>(
    () =>
      powerThrottling.series
        .toSorted((a, b) => b.sustained.tflops - a.sustained.tflops)
        .map((entry) => ({
          key: entry.format,
          label: formatLabel(entry),
          color: trainium3SeriesColor(SLOT[entry.format], theme),
          ...(DASHED.has(entry.format) ? { dash: '5 3' } : {}),
          // Sampled every 10 ms at the onset: markers would cover the line.
          marker: 'none' as const,
          points: entry.points
            .filter((point) => point.t <= AXIS_END_S)
            .map((point) => ({
              // Where the window end sits on the axis; the time itself is in the row.
              x: TIME_AXIS.position(point.t),
              y: point.tflops,
              seriesKey: entry.format,
              row: { ...point, format: entry.format },
            })),
        })),
    [powerThrottling, theme],
  );

  // A dotted rule where the two pieces of the time axis meet, so the change of scale is not hidden.
  const references = useMemo<Trn3ReferenceLine[]>(
    () => [
      {
        key: 'time-scale-join',
        axis: 'x',
        value: TIME_AXIS.position(AXIS_MIDDLE_S),
        label: t.join,
        labelAnchor: 'start',
      },
    ],
    [t],
  );

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const row = point.row as unknown as {
      format: PowerFormat;
      t: number;
      windowSeconds: number;
      min: number;
      max: number;
    };
    const entry = powerSeries(row.format);
    const { sustained } = entry;
    return {
      title: t.tooltip.window(
        seconds(row.t - row.windowSeconds, row.windowSeconds),
        seconds(row.t, row.windowSeconds),
      ),
      subtitle: formatLabel(entry),
      metrics: [
        { label: t.tooltip.mean(gpus), value: count(point.y) },
        { label: t.tooltip.range, value: t.tooltip.rangeValue(count(row.min), count(row.max)) },
        {
          label: t.tooltip.ofRoofline(count(entry.rooflineTflops)),
          value: percent(powerRooflinePct(entry, point.y)),
        },
        {
          label: t.tooltip.sustained(sustainedSeconds, loadSeconds),
          value: t.tooltip.sustainedValue(
            count(sustained.tflops),
            percent(powerRooflinePct(entry, sustained.tflops)),
          ),
        },
        {
          label: t.tooltip.clockPower,
          value: t.tooltip.clockPowerValue(
            count(sustained.smClockMhz),
            count(sustained.boardPowerW),
          ),
        },
      ],
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="rubin" current={TEST} />
      <Trn3LineChart
        chartId={CHART}
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          // Linear in axis positions, which are log in time: see TIME_AXIS.
          scale: 'linear',
          domain: [-AXIS_PAD, 1 + AXIS_PAD],
          tickValues: timeTicks,
          tickFormat: tickLabel,
        }}
        references={references}
        y={{ label: t.yLabel, scale: 'linear', tickFormat: count }}
        curve="linear"
        tooltip={tooltip}
        csv={() => ({
          headers: [
            'format',
            'k',
            'window_end_s',
            'window_s',
            'tflops_per_gpu_mean',
            'tflops_per_gpu_min',
            'tflops_per_gpu_max',
          ],
          rows: powerThrottling.series.flatMap((entry) =>
            entry.points
              .filter((point) => point.t <= AXIS_END_S)
              .map((point) => [
                entry.format,
                entry.k,
                point.t,
                point.windowSeconds,
                point.tflops,
                point.min,
                point.max,
              ]),
          ),
          notes: [t.csvNote],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title}
              <HeadingQualifier>{t.subtitle(sms, gpus, count(boardPowerLimitW))}</HeadingQualifier>
            </Heading>
          </div>
        }
      />
    </div>
  );
}
