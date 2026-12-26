'use client';

import { useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { trainium3SeriesColor } from '../../trainium3/palette';
import {
  Trn3LineChart,
  type Trn3Point,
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

/** Half-decade ticks over the 10 ms to 180 s the load is drawn for. */
const TIME_TICKS = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100];
/** Pixels a time label needs; a narrow plot keeps the whole decades. */
const TIME_TICK_SPACING = 44;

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
  tooltip: {
    window: (from: string, to: string) => `${from} to ${to} s`,
    mean: (gpus: number) => `TFLOP/s per GPU, mean of ${gpus}`,
    range: 'Lowest to highest GPU',
    rangeValue: (min: string, max: string) => `${min} to ${max}`,
    ofRoofline: (roofline: string) => `Of the dense roofline, ${roofline} TFLOP/s`,
    sustained: (span: number) => `Sustained, last ${span} s`,
    sustainedValue: (tflops: string, share: string) => `${tflops} TFLOP/s · ${share}`,
    clockPower: 'Sustained SM clock and board power',
    clockPowerValue: (mhz: string, watts: string) => `${mhz} MHz · ${watts} W`,
  },
  csvNote:
    'Rubin tcgen05.mma throughput over time under the software power cap, mean of 4 GPUs loaded at once',
};

const ZH: typeof EN = {
  aria: 'Rubin 功耗降频图表：单 GPU 张量核心吞吐量随负载开始后时间的变化，每种元素格式一条线',
  title: '功耗上限下 tcgen05.mma 吞吐量随时间的变化',
  subtitle: (sms: number, gpus: number, limit: string) =>
    `VR NVL72 · 全部 ${sms} 个 SM 运行 MMA 循环，操作数为随机值 · ${gpus} 个 GPU 同时加载，取 ${gpus} 个 GPU 的平均值 · 单 GPU 功耗上限 ${limit} W · 初步结果：单个 tray、单晚测试`,
  xLabel: '负载开始后的时间（s）',
  yLabel: '单 GPU TFLOP/s',
  tooltip: {
    window: (from: string, to: string) => `${from} 至 ${to} s`,
    mean: (gpus: number) => `单 GPU TFLOP/s，${gpus} 个 GPU 的平均值`,
    range: '最低与最高的 GPU',
    rangeValue: (min: string, max: string) => `${min} 至 ${max}`,
    ofRoofline: (roofline: string) => `占稠密 roofline（${roofline} TFLOP/s）的比例`,
    sustained: (span: number) => `持续吞吐量（最后 ${span} s）`,
    sustainedValue: (tflops: string, share: string) => `${tflops} TFLOP/s · ${share}`,
    clockPower: '持续阶段的 SM 时钟与板级功耗',
    clockPowerValue: (mhz: string, watts: string) => `${mhz} MHz · ${watts} W`,
  },
  csvNote: 'Rubin tcgen05.mma 在软件功耗上限下吞吐量随时间的变化，4 个 GPU 同时加载时的平均值',
};

const STRINGS = { en: EN, zh: ZH } as const;

/** The Rubin Power Throttling page. It draws the result the read-only API serves. */
export function PowerThrottlingContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const { sms, gpus, boardPowerLimitW, sustainedSeconds, powerThrottling } =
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
          points: entry.points.map((point) => ({
            x: point.t,
            y: point.tflops,
            seriesKey: entry.format,
            row: { ...point, format: entry.format },
          })),
        })),
    [powerThrottling, theme],
  );

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const row = point.row as unknown as {
      format: PowerFormat;
      windowSeconds: number;
      min: number;
      max: number;
    };
    const entry = powerSeries(row.format);
    const { sustained } = entry;
    return {
      title: t.tooltip.window(
        seconds(point.x - row.windowSeconds, row.windowSeconds),
        seconds(point.x, row.windowSeconds),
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
          label: t.tooltip.sustained(sustainedSeconds),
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
          scale: 'log',
          tickValues: TIME_TICKS,
          minTickSpacing: TIME_TICK_SPACING,
          tickFormat: String,
        }}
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
            entry.points.map((point) => [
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
