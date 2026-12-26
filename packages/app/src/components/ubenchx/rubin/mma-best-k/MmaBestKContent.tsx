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
import { isaPeakFlopPerCycleSm, MMA_FORMATS, type MmaFormat } from '../mma-shapes/result';
import { MMA_BEST_K_RESULT } from './result';

const TEST = 'mma-best-k';
const CHART = 'rubin-mma-best-k';

/** A fixed palette slot per format; the peak line takes one no format uses. */
const SLOT: Record<MmaFormat, number> = {
  bf16: 0,
  fp8: 1,
  mxfp8: 2,
  nvfp4: 3,
  'nvfp4-sparse': 6,
};
const PEAK_SLOT = 7;
/**
 * MXFP8 and sparse NVFP4 reach the same rate as FP8 and dense NVFP4 at a K they share: a ring
 * keeps each visible around the dot it sits on.
 */
const RINGED: readonly MmaFormat[] = ['mxfp8', 'nvfp4-sparse'];

const EN = {
  aria: 'Rubin tcgen05.mma chart: the best FLOPs per cycle per SM at each K, one line per format',
  title: 'Best FLOPs per cycle per SM at each K, per format',
  subtitle: (depth: string, mhz: string) =>
    `VR NVL72 · the best shape at each K, over every cta_group, M, N and A source · ${depth} MMAs per commit · ${mhz} MHz SM clock`,
  xLabel: 'K per MMA (logical K for sparse)',
  yLabel: 'Best FLOPs per cycle per SM',
  formats: {
    bf16: 'BF16',
    fp8: 'FP8 E4M3',
    mxfp8: 'MXFP8',
    nvfp4: 'NVFP4 dense',
    'nvfp4-sparse': 'NVFP4 sparse (preliminary)',
  },
  peak: 'ISA peak, 512 x K',
  tooltip: {
    k: (k: number) => `K = ${k}`,
    rate: 'Best FLOPs per cycle per SM',
    peak: 'ISA peak',
    ofPeak: 'Of the ISA peak',
    perGpu: 'Per GPU at this rate',
    shape: 'Reached by',
    shapeValue: (ctaGroup: number, m: number, n: number, source: string) =>
      `cta_group ${ctaGroup}, M ${m}, N ${n}, ${source}`,
    sources: { tmem: 'A from TMEM', smem: 'A from SMEM' },
    cycles: 'Cycles per MMA',
    peakSummary:
      'The rate a full MMA pipe gives: 512 x K FLOPs per SM and cycle. It doubles with K, as each format’s K doubles with the halving of its element width.',
    sparseSummary:
      'Dense-equivalent: 2 x M x N x logical K, as NVIDIA counts a sparse MMA. From a preliminary run: one tray, one night, no second run.',
  },
  legendKey:
    'Each point is the fastest of every shape the sweeps ran at that format and K. Every one sits within 0.2% of 512 x K: on Rubin the K of an MMA, not its element format, sets the rate per cycle.',
  csvNote: 'Rubin tcgen05.mma best FLOPs per cycle per SM at each format and K',
};

const ZH: typeof EN = {
  aria: 'Rubin tcgen05.mma 图表：各 K 下的最佳每周期每 SM FLOPs，每种格式一条线',
  title: '各格式在每个 K 下的最佳每周期每 SM FLOPs',
  subtitle: (depth: string, mhz: string) =>
    `VR NVL72 · 每个 K 下的最佳形状（遍历所有 cta_group、M、N 与 A 来源）· 每次 commit ${depth} 条 MMA · SM 时钟 ${mhz} MHz`,
  xLabel: '每条 MMA 的 K（稀疏为逻辑 K）',
  yLabel: '最佳每周期每 SM 的 FLOPs',
  formats: {
    bf16: 'BF16',
    fp8: 'FP8 E4M3',
    mxfp8: 'MXFP8',
    nvfp4: 'NVFP4 稠密',
    'nvfp4-sparse': 'NVFP4 稀疏（初步结果）',
  },
  peak: 'ISA 峰值，512 x K',
  tooltip: {
    k: (k: number) => `K = ${k}`,
    rate: '最佳每周期每 SM 的 FLOPs',
    peak: 'ISA 峰值',
    ofPeak: '占 ISA 峰值',
    perGpu: '按此速率的单 GPU 算力',
    shape: '对应形状',
    shapeValue: (ctaGroup: number, m: number, n: number, source: string) =>
      `cta_group ${ctaGroup}，M ${m}，N ${n}，${source}`,
    sources: { tmem: 'A 来自 TMEM', smem: 'A 来自 SMEM' },
    cycles: '每条 MMA 的周期数',
    peakSummary:
      '满载 MMA 流水线的速率：每 SM 每周期 512 x K FLOPs。它随 K 翻倍，而各格式的 K 随元素位宽减半而翻倍。',
    sparseSummary:
      '按等效稠密口径计算：2 x M x N x 逻辑 K，与 NVIDIA 对稀疏 MMA 的口径一致。数据来自一次初步测量：单机架、单晚测试，未重复运行。',
  },
  legendKey:
    '每个点是该格式在该 K 下所测全部形状中最快的一个。所有点都在 512 x K 的 0.2% 以内：在 Rubin 上，决定每周期速率的是 MMA 的 K，而非元素格式。',
  csvNote: 'Rubin tcgen05.mma 各格式、各 K 下的最佳每周期每 SM FLOPs',
};

const STRINGS = { en: EN, zh: ZH } as const;

const count = (value: number) => value.toLocaleString('en-US');

/** The Rubin MMA Best per K page. It draws the result the read-only API serves. */
export function MmaBestKContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const { smClockMhz, sms, depth, mmaBestPerK } = MMA_BEST_K_RESULT;
  const perGpu = (flopPerCycleSm: number) => (flopPerCycleSm * sms * smClockMhz * 1e6) / 1e15;
  const ks = [...new Set(mmaBestPerK.map((entry) => entry.k))].toSorted((a, b) => a - b);

  const series = useMemo<Trn3Series[]>(() => {
    const formats = MMA_FORMATS.map((format) => ({
      key: format,
      label: t.formats[format],
      color: trainium3SeriesColor(SLOT[format], theme),
      ...(RINGED.includes(format) ? { marker: 'open' as const } : {}),
      points: mmaBestPerK
        .filter((entry) => entry.format === format)
        .map((entry) => ({
          x: entry.k,
          y: entry.flopPerCycleSm,
          seriesKey: format,
          row: { ...entry },
        })),
    }));
    const peak = {
      key: 'isa-peak',
      label: t.peak,
      color: trainium3SeriesColor(PEAK_SLOT, theme),
      dash: '2 4',
      marker: 'none' as const,
      points: ks.map((k) => ({
        x: k,
        y: isaPeakFlopPerCycleSm(k),
        seriesKey: 'isa-peak',
        row: { k, isaPeakFlopPerCycleSm: isaPeakFlopPerCycleSm(k), format: 'isa-peak' },
      })),
    };
    return [peak, ...formats];
  }, [ks, mmaBestPerK, t, theme]);

  const tooltip = (point: Trn3Point): Trn3TooltipContent => {
    const row = point.row as unknown as {
      format: MmaFormat | 'isa-peak';
      k: number;
      ctaGroup: number;
      m: number;
      n: number;
      source: 'tmem' | 'smem';
      cycPerMma: number;
    };
    const peak = isaPeakFlopPerCycleSm(row.k);
    if (row.format === 'isa-peak')
      return {
        title: `${t.peak} · ${t.tooltip.k(row.k)}`,
        metrics: [
          { label: t.tooltip.peak, value: count(peak) },
          { label: t.tooltip.perGpu, value: `${perGpu(peak).toFixed(2)} PFLOP/s` },
        ],
        summary: t.tooltip.peakSummary,
      };
    return {
      title: `${t.formats[row.format]} · ${t.tooltip.k(row.k)}`,
      metrics: [
        { label: t.tooltip.rate, value: count(Math.round(point.y)) },
        { label: t.tooltip.peak, value: count(peak) },
        { label: t.tooltip.ofPeak, value: `${((100 * point.y) / peak).toFixed(2)}%` },
        { label: t.tooltip.perGpu, value: `${perGpu(point.y).toFixed(2)} PFLOP/s` },
        {
          label: t.tooltip.shape,
          value: t.tooltip.shapeValue(row.ctaGroup, row.m, row.n, t.tooltip.sources[row.source]),
        },
        { label: t.tooltip.cycles, value: row.cycPerMma.toFixed(2) },
      ],
      ...(row.format === 'nvfp4-sparse' ? { summary: t.tooltip.sparseSummary } : {}),
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="rubin" current={TEST} />
      <Trn3LineChart
        chartId={CHART}
        test={TEST}
        series={series}
        x={{ label: t.xLabel, scale: 'linear', tickValues: ks, tickFormat: String }}
        y={{ label: t.yLabel, scale: 'linear', tickFormat: count }}
        curve="linear"
        tooltip={tooltip}
        legendKey={t.legendKey}
        csv={() => ({
          headers: [
            'format',
            'k',
            'best_flops_per_cycle_per_sm',
            'isa_peak_flops_per_cycle_per_sm',
            'cta_group',
            'm',
            'n',
            'a_source',
            'cycles_per_mma',
          ],
          rows: mmaBestPerK.map((entry) => [
            entry.format,
            entry.k,
            entry.flopPerCycleSm,
            entry.isaPeakFlopPerCycleSm,
            entry.ctaGroup,
            entry.m,
            entry.n,
            entry.source,
            entry.cycPerMma,
          ]),
          notes: [t.csvNote],
        })}
        caption={
          <div className="md:pr-64">
            <Heading as="h2" level="card">
              {t.title}
              <HeadingQualifier>{t.subtitle(count(depth), count(smClockMhz))}</HeadingQualifier>
            </Heading>
          </div>
        }
      />
    </div>
  );
}
