'use client';

import { useMemo, useState } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import { useLocale } from '@/lib/i18n/use-locale';

import { trainium3SeriesColor, TRAINIUM3_SERIES_SLOTS } from '../../trainium3/palette';
import {
  Trn3LineChart,
  type Trn3Point,
  type Trn3ReferenceLine,
  type Trn3Series,
  type Trn3TooltipContent,
} from '../../trainium3/Trn3LineChart';
import { Trn3Select } from '../../trainium3/Trn3Select';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { UbenchxHub } from '../../UbenchxHub';
import {
  isaPeakFlopPerCycleSm,
  mmaKsOf,
  mmaShapesOf,
  MMA_FORMATS,
  MMA_SHAPES_RESULT,
  neededFlopPerCycleSm,
  type MmaFormat,
  type MmaShapeSeries,
} from './result';

const TEST = 'mma-shapes';
const CHART = 'rubin-mma-shapes';

/** The only format of the page that comes from the preliminary sparse run. */
const PRELIMINARY: MmaFormat = 'nvfp4-sparse';

const EN = {
  aria: 'Rubin tcgen05.mma chart: FLOPs per cycle per SM against N, one line per shape',
  title: 'FLOPs per cycle per SM, for every tcgen05.mma shape',
  subtitle: (depth: string, mhz: string) =>
    `VR NVL72 · one cluster at a time, 1 or 2 SMs · ${depth} MMAs per commit · ${mhz} MHz SM clock`,
  preliminary: 'preliminary: one tray, one night, no second run',
  xLabel: 'N (columns of D) per MMA',
  yLabel: 'FLOPs per cycle per SM',
  format: 'Element format',
  formatTooltip:
    'The element format of A and B. Each has its own K per MMA, its own ISA peak and its own marketed rate. NVFP4 sparse is the 2:4 instruction, counted dense-equivalent as NVIDIA counts it.',
  formats: {
    bf16: 'BF16 (kind::f16)',
    fp8: 'FP8 E4M3 (kind::f8f6f4)',
    mxfp8: 'MXFP8 (kind::mxf8f6f4)',
    nvfp4: 'NVFP4 dense (kind::mxf4nvf4)',
    'nvfp4-sparse': 'NVFP4 sparse (tcgen05.mma.sp)',
  },
  sources: {
    tmem: 'A from tensor memory (TMEM)',
    smem: 'A from shared memory (SMEM)',
  },
  shape: (k: number, ctaGroup: number, m: number) => `K ${k}, cta_group ${ctaGroup}, M ${m}`,
  references: {
    marketed: (pflops: string, value: string) =>
      `Needed per SM per cycle for the marketed ${pflops} PFLOP/s: ${value}`,
    peak: (k: number, value: string) => `ISA peak, K ${k}: ${value}`,
  },
  tooltip: {
    n: (n: number) => `N = ${n}`,
    rate: 'FLOPs per cycle per SM',
    ofPeak: 'Of the ISA peak',
    perGpu: 'Per GPU at this rate',
    cycles: 'Cycles per MMA',
    denseEquivalent:
      'FLOPs are dense-equivalent: 2 x M x N x logical K, as NVIDIA counts a sparse MMA. Half of A is zero and not stored.',
  },
  legendKey:
    'One line per shape of the instruction. A shape is a (cta_group, M, K); a cta_group 2 MMA runs on two SMs, and its FLOPs are divided by two so every line is per SM. The marketed line is NVIDIA’s published rate over 212 SMs at this 2,424 MHz clock: its FP8 and dense NVFP4 figures imply about 2,519 MHz instead, so at this clock a shape sitting on the ISA peak still falls about 4% short of the line.',
  csvNote: 'Rubin tcgen05.mma FLOPs per cycle per SM, every shape at 1,024 MMAs per commit',
};

const ZH: typeof EN = {
  aria: 'Rubin tcgen05.mma 图表：每周期每 SM 的 FLOPs 随 N 的变化，每种形状一条线',
  title: '各 tcgen05.mma 形状的每周期每 SM FLOPs',
  subtitle: (depth: string, mhz: string) =>
    `VR NVL72 · 每次仅运行一个 cluster（1 或 2 个 SM）· 每次 commit ${depth} 条 MMA · SM 时钟 ${mhz} MHz`,
  preliminary: '初步结果：单机架、单晚测试，未重复运行',
  xLabel: '每条 MMA 的 N（D 的列数）',
  yLabel: '每周期每 SM 的 FLOPs',
  format: '元素格式',
  formatTooltip:
    'A 与 B 的元素格式。每种格式有各自的每条 MMA 的 K、各自的 ISA 峰值和各自的标称算力。NVFP4 稀疏为 2:4 指令，按 NVIDIA 的口径折算为等效稠密 FLOPs。',
  formats: {
    bf16: 'BF16（kind::f16）',
    fp8: 'FP8 E4M3（kind::f8f6f4）',
    mxfp8: 'MXFP8（kind::mxf8f6f4）',
    nvfp4: 'NVFP4 稠密（kind::mxf4nvf4）',
    'nvfp4-sparse': 'NVFP4 稀疏（tcgen05.mma.sp）',
  },
  sources: {
    tmem: 'A 来自张量内存（TMEM）',
    smem: 'A 来自共享内存（SMEM）',
  },
  shape: (k: number, ctaGroup: number, m: number) => `K ${k}，cta_group ${ctaGroup}，M ${m}`,
  references: {
    marketed: (pflops: string, value: string) =>
      `达到标称 ${pflops} PFLOP/s 所需的每周期每 SM FLOPs：${value}`,
    peak: (k: number, value: string) => `ISA 峰值，K ${k}：${value}`,
  },
  tooltip: {
    n: (n: number) => `N = ${n}`,
    rate: '每周期每 SM 的 FLOPs',
    ofPeak: '占 ISA 峰值',
    perGpu: '按此速率的单 GPU 算力',
    cycles: '每条 MMA 的周期数',
    denseEquivalent:
      'FLOPs 按等效稠密口径计算：2 x M x N x 逻辑 K，与 NVIDIA 对稀疏 MMA 的口径一致。A 有一半为零且不存储。',
  },
  legendKey:
    '每种指令形状一条线。形状由 (cta_group, M, K) 确定；cta_group 2 的 MMA 在两个 SM 上执行，其 FLOPs 已除以 2，因此每条线都是单 SM 口径。标称线为 NVIDIA 公布的算力除以 212 个 SM 和此处的 2,424 MHz 时钟：其 FP8 与稠密 NVFP4 数字对应约 2,519 MHz，因此在此时钟下，即使形状达到 ISA 峰值，仍比该线低约 4%。',
  csvNote: 'Rubin tcgen05.mma 每周期每 SM 的 FLOPs，每次 commit 1,024 条 MMA 下的全部形状',
};

const STRINGS = { en: EN, zh: ZH } as const;

const count = (value: number) => value.toLocaleString('en-US');
const seriesKey = (entry: MmaShapeSeries) =>
  `${entry.k}-${entry.ctaGroup}-${entry.m}-${entry.source}`;

/** Powers of two from 8, the N the sweep ran. */
const N_TICKS = [8, 32, 64, 128, 192, 256];

/** The Rubin MMA Shapes page. It draws the result the read-only API serves. */
export function MmaShapesContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const [format, setFormat] = useState<MmaFormat>('nvfp4');
  const { smClockMhz, sms, depth, marketedPflops } = MMA_SHAPES_RESULT;
  const perGpu = (flopPerCycleSm: number) => (flopPerCycleSm * sms * smClockMhz * 1e6) / 1e15;

  const shapes = useMemo(() => mmaShapesOf(format), [format]);

  const series = useMemo<Trn3Series[]>(() => {
    // A colour follows the shape, so the same (K, cta_group, M) keeps it as the A source changes.
    const slots = [...new Set(shapes.map((entry) => `${entry.k}-${entry.ctaGroup}-${entry.m}`))];
    return shapes.map((entry) => ({
      key: seriesKey(entry),
      label: t.shape(entry.k, entry.ctaGroup, entry.m),
      section: t.sources[entry.source],
      color: trainium3SeriesColor(
        slots.indexOf(`${entry.k}-${entry.ctaGroup}-${entry.m}`) % TRAINIUM3_SERIES_SLOTS,
        theme,
      ),
      ...(entry.source === 'smem' ? { dash: '5 3' } : {}),
      points: entry.points.map((point) => ({
        x: point.n,
        y: point.flopPerCycleSm,
        seriesKey: seriesKey(entry),
        row: { ...point, k: entry.k, ctaGroup: entry.ctaGroup, m: entry.m, source: entry.source },
      })),
    }));
  }, [shapes, t, theme]);

  const references = useMemo<Trn3ReferenceLine[]>(() => {
    const needed = neededFlopPerCycleSm(format);
    return [
      {
        key: 'marketed',
        value: needed,
        labelAnchor: 'start',
        label: t.references.marketed(String(marketedPflops[format]), count(Math.round(needed))),
      },
      ...mmaKsOf(format).map((k) => ({
        key: `peak-${k}`,
        value: isaPeakFlopPerCycleSm(k),
        label: t.references.peak(k, count(isaPeakFlopPerCycleSm(k))),
      })),
    ];
  }, [format, marketedPflops, t]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const row = point.row as {
      k: number;
      ctaGroup: number;
      m: number;
      source: 'tmem' | 'smem';
      cycPerMma: number;
    };
    const peak = isaPeakFlopPerCycleSm(row.k);
    return {
      title: t.tooltip.n(point.x),
      subtitle: `${t.shape(row.k, row.ctaGroup, row.m)} · ${t.sources[row.source]}`,
      metrics: [
        { label: t.tooltip.rate, value: count(Math.round(point.y)) },
        { label: t.tooltip.ofPeak, value: `${((100 * point.y) / peak).toFixed(1)}%` },
        { label: t.tooltip.perGpu, value: `${perGpu(point.y).toFixed(2)} PFLOP/s` },
        { label: t.tooltip.cycles, value: row.cycPerMma.toFixed(2) },
      ],
      ...(format === 'nvfp4-sparse' ? { summary: t.tooltip.denseEquivalent } : {}),
    };
  };

  const subtitle = `${t.subtitle(count(depth), count(smClockMhz))}${
    format === PRELIMINARY ? ` · ${t.preliminary}` : ''
  }`;

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub
        hardware="rubin"
        current={TEST}
        chartControls={
          <Trn3Select
            id={`${CHART}-format`}
            label={t.format}
            tooltip={t.formatTooltip}
            value={format}
            options={MMA_FORMATS.map((value) => ({ value, label: t.formats[value] }))}
            onChange={setFormat}
            test={TEST}
            control="format"
          />
        }
      />
      <Trn3LineChart
        // Another format is another y range: the zoom starts over.
        key={format}
        chartId={CHART}
        test={TEST}
        series={series}
        x={{
          label: t.xLabel,
          scale: 'linear',
          tickValues: N_TICKS,
          tickFormat: String,
        }}
        y={{ label: t.yLabel, scale: 'linear', tickFormat: count }}
        curve="linear"
        references={references}
        tooltip={tooltip}
        legendKey={t.legendKey}
        csv={() => ({
          headers: [
            'format',
            'k',
            'cta_group',
            'm',
            'n',
            'a_source',
            'flops_per_cycle_per_sm',
            'cycles_per_mma',
          ],
          rows: MMA_SHAPES_RESULT.mmaShapes.series.flatMap((entry) =>
            entry.points.map((point) => [
              entry.format,
              entry.k,
              entry.ctaGroup,
              entry.m,
              point.n,
              entry.source,
              point.flopPerCycleSm,
              point.cycPerMma,
            ]),
          ),
          notes: [t.csvNote],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title}
              <HeadingQualifier>{subtitle}</HeadingQualifier>
            </Heading>
          </div>
        }
      />
    </div>
  );
}
