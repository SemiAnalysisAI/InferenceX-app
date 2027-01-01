'use client';

import type * as d3 from 'd3';
import { useCallback, useMemo } from 'react';

import { Heading, HeadingQualifier } from '@/components/ui/heading';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { contrastColors } from '@/lib/d3-chart/contrast-colors';
import { useLocale } from '@/lib/i18n/use-locale';

import { trainium3SeriesColor } from '../../trainium3/palette';
import { useTrainium3Theme } from '../../trainium3/use-trainium3-theme';
import { UbenchxHub } from '../../UbenchxHub';
import { isaPeakFlopPerCycleSm, MMA_FORMATS, type MmaFormat } from '../mma-shapes/result';
import {
  RubinColumnChart,
  type RubinColumnBandScale,
  type RubinColumnEntry,
  type RubinColumnGroup,
  type RubinColumnValueScale,
} from '../RubinColumnChart';
import styles from './MmaBestK.module.css';
import { MMA_BEST_K_RESULT, type MmaBestKEntry } from './result';

const TEST = 'mma-best-k';
const CHART = 'rubin-mma-best-k';
const MARKETED = 'marketed';
/** The most bars one format has: each format's bars take this share of its group. */
const MAX_BARS = 3;
const BAR_GAP = 4;
const LABEL_PX = 11;
const LABEL_INSET = 6;

const EN = {
  aria: 'Rubin tcgen05.mma chart: the best FLOPs per cycle per SM at each K, grouped by format',
  title: 'Best MMA throughput by K',
  yLabel: 'Best FLOPs per cycle per SM',
  inspect: 'Inspect format and K',
  measured: 'Measured',
  unit: 'FLOPs / cycle / SM',
  formats: {
    bf16: 'BF16',
    fp8: 'FP8 E4M3',
    mxfp8: 'MXFP8',
    nvfp4: 'NVFP4 dense',
    'nvfp4-sparse': 'NVFP4 sparse (preliminary)',
  },
  section: 'K per MMA',
  kLabel: (k: number) => `K ${k}`,
  marketed: 'Marketed FLOPs per cycle per SM',
  marketedValue: (value: string) => `Marketed ${value}`,
  tooltip: {
    rate: 'Best FLOPs per cycle per SM',
    marketed: 'Marketed',
    ofMarketed: 'Of marketed',
    perGpu: 'Per GPU at this rate',
    shape: 'Reached by',
    shapeValue: (ctaGroup: number, m: number, n: number, source: string) =>
      `cta_group ${ctaGroup}, M ${m}, N ${n}, ${source}`,
    sources: { tmem: 'A from TMEM', smem: 'A from SMEM' },
    cycles: 'Cycles per MMA',
    sparseSummary:
      'Dense-equivalent: 2 x M x N x logical K, as NVIDIA counts a sparse MMA. From a preliminary run: one tray, one night, no second run.',
  },
  csvNote: 'Rubin tcgen05.mma best FLOPs per cycle per SM at each format and K',
};

const ZH: typeof EN = {
  aria: 'Rubin tcgen05.mma 图表：各 K 下的最佳每周期每 SM FLOPs，按格式分组',
  title: '各 K 值下的最佳 MMA 吞吐量',
  yLabel: '最佳每周期每 SM 的 FLOPs',
  inspect: '查看格式和 K 值',
  measured: '实测',
  unit: '每周期每 SM 的 FLOPs',
  formats: {
    bf16: 'BF16',
    fp8: 'FP8 E4M3',
    mxfp8: 'MXFP8',
    nvfp4: 'NVFP4 稠密',
    'nvfp4-sparse': 'NVFP4 稀疏（初步结果）',
  },
  section: '每条 MMA 的 K',
  kLabel: (k: number) => `K ${k}`,
  marketed: '标称每周期每 SM FLOPs',
  marketedValue: (value: string) => `标称 ${value}`,
  tooltip: {
    rate: '最佳每周期每 SM 的 FLOPs',
    marketed: '标称',
    ofMarketed: '占标称',
    perGpu: '按此速率的单 GPU 算力',
    shape: '对应形状',
    shapeValue: (ctaGroup: number, m: number, n: number, source: string) =>
      `cta_group ${ctaGroup}，M ${m}，N ${n}，${source}`,
    sources: { tmem: 'A 来自 TMEM', smem: 'A 来自 SMEM' },
    cycles: '每条 MMA 的周期数',
    sparseSummary:
      '按等效稠密口径计算：2 x M x N x 逻辑 K，与 NVIDIA 对稀疏 MMA 的口径一致。数据来自一次初步测量：单机架、单晚测试，未重复运行。',
  },
  csvNote: 'Rubin tcgen05.mma 各格式、各 K 下的最佳每周期每 SM FLOPs',
};

const STRINGS = { en: EN, zh: ZH } as const;

const count = (value: number) => value.toLocaleString('en-US');
const kKey = (k: number) => `k-${k}`;
const barKey = (entry: MmaBestKEntry) => `${entry.format}-${entry.k}`;

const { smClockMhz, sms, mmaBestPerK, marketedFlopPerCycleSm } = MMA_BEST_K_RESULT;
/** The selected bar and its hover card both use the unrounded rate and the format's reference. */
const marketedShare = (entry: MmaBestKEntry) =>
  (100 * entry.flopPerCycleSm) / marketedFlopPerCycleSm[entry.format];
const shareLabel = (entry: MmaBestKEntry) => `${marketedShare(entry).toFixed(1)}%`;

/** PFLOP/s of one GPU at a rate per SM and cycle. */
const perGpu = (flopPerCycleSm: number) => (flopPerCycleSm * sms * smClockMhz * 1e6) / 1e15;
const KS = [...new Set(mmaBestPerK.map((entry) => entry.k))].toSorted((a, b) => a - b);
const Y_TICKS = [0, 20_000, 40_000, 60_000, 80_000, 100_000];

/** The x of each bar: a format's bars sit side by side, centred in its group. */
function barX(x: RubinColumnBandScale, entry: MmaBestKEntry, bars: readonly MmaBestKEntry[]) {
  const width = x.bandwidth() / MAX_BARS;
  const index = bars.indexOf(entry);
  const start = (x(entry.format) ?? 0) + (x.bandwidth() - width * bars.length) / 2;
  return { x: start + index * width + BAR_GAP / 2, width: Math.max(1, width - BAR_GAP) };
}

/** Shows a text only when it fits the room, measured as drawn. */
function fitText(
  text: d3.Selection<SVGTextElement, MmaBestKEntry, SVGGElement, unknown>,
  room: (entry: MmaBestKEntry) => number,
) {
  text.attr('display', null).attr('display', function (entry) {
    return this.getComputedTextLength() <= room(entry) ? null : 'none';
  });
}

/** The Rubin MMA Best per K page. It draws the result the read-only API serves. */
export function MmaBestKContent() {
  const t = STRINGS[useLocale()];
  const theme = useTrainium3Theme();
  const colors = useMemo(
    () => new Map(KS.map((k, index) => [k, trainium3SeriesColor(index, theme)])),
    [theme],
  );
  const marketedColor = trainium3SeriesColor(7, theme);

  const entries = useMemo<RubinColumnEntry[]>(
    () => [
      ...KS.map((k) => ({
        key: kKey(k),
        label: t.kLabel(k),
        section: t.section,
        color: colors.get(k)!,
      })),
      {
        key: MARKETED,
        label: t.marketed,
        color: marketedColor,
        swatch: (
          <svg width="24" height="12" viewBox="0 0 24 12" aria-hidden="true">
            <line
              x1="1"
              x2="23"
              y1="6"
              y2="6"
              stroke={marketedColor}
              strokeWidth="2"
              strokeDasharray="4 3"
            />
          </svg>
        ),
      },
    ],
    [colors, marketedColor, t],
  );

  const view = useCallback(
    (shown: ReadonlySet<string>) => ({
      groups: MMA_FORMATS,
      data: mmaBestPerK.filter((entry) => shown.has(kKey(entry.k))),
    }),
    [],
  );

  const draw = useCallback(
    (
      group: RubinColumnGroup,
      { x, y }: { x: RubinColumnBandScale; y: RubinColumnValueScale },
      data: MmaBestKEntry[],
      shown: ReadonlySet<string>,
      reading?: MmaBestKEntry,
    ) => {
      const barsOf = (format: MmaFormat) => data.filter((entry) => entry.format === format);
      const base = y(0);

      // One marketed line per format, across its group, labelled above.
      const lines = group
        .selectAll<SVGGElement, MmaFormat>('g.rubin-mma-marketed')
        .data(shown.has(MARKETED) ? MMA_FORMATS : [], (format) => format)
        .join((enter) => {
          const line = enter.append('g').attr('class', 'rubin-mma-marketed');
          line.append('line').attr('stroke-width', 2).attr('stroke-dasharray', '4 3');
          line
            .append('text')
            .attr('text-anchor', 'middle')
            .attr('font-size', LABEL_PX)
            .style('font-variant-numeric', 'tabular-nums')
            .style('pointer-events', 'none');
          return line;
        })
        .attr('data-line-key', MARKETED)
        .attr('data-format', (format) => format)
        .attr('data-value', (format) => marketedFlopPerCycleSm[format]);
      lines
        .select('line')
        .attr('stroke', marketedColor)
        .attr('x1', (format) => x(format) ?? 0)
        .attr('x2', (format) => (x(format) ?? 0) + x.bandwidth())
        .attr('y1', (format) => y(marketedFlopPerCycleSm[format]))
        .attr('y2', (format) => y(marketedFlopPerCycleSm[format]));
      const marketed = lines
        .select<SVGTextElement>('text')
        .attr('x', (format) => (x(format) ?? 0) + x.bandwidth() / 2)
        .attr('y', (format) => y(marketedFlopPerCycleSm[format]) - 6)
        .style('fill', 'var(--foreground)')
        .text((format) => t.marketedValue(count(marketedFlopPerCycleSm[format])));
      // The legend names the line, so narrow columns carry the number alone.
      if (marketed.nodes().some((label) => label.getComputedTextLength() + BAR_GAP > x.step()))
        marketed.text((format) => count(marketedFlopPerCycleSm[format]));

      // Identical reference values share a baseline. Stagger just the close pairs on narrow screens.
      marketed.attr('dy', (format, index, labels) => {
        const previous = MMA_FORMATS[index - 1];
        if (
          previous === undefined ||
          marketedFlopPerCycleSm[format] !== marketedFlopPerCycleSm[previous]
        )
          return null;
        return labels[index].getComputedTextLength() + BAR_GAP > x.step()
          ? -LABEL_PX - BAR_GAP
          : null;
      });

      const bars = group
        .selectAll<SVGGElement, MmaBestKEntry>('g.rubin-mma-bar')
        .data(data, barKey)
        .join((enter) => {
          const bar = enter.append('g').attr('class', 'rubin-mma-bar');
          // The gap between adjacent bars accepts a tap without changing the painted width.
          bar
            .append('rect')
            .attr('class', 'rubin-mma-bar-fill')
            .attr('stroke', 'transparent')
            .attr('stroke-width', BAR_GAP);
          for (const label of ['rubin-mma-bar-value', 'rubin-mma-bar-k'])
            bar
              .append('text')
              .attr('class', label)
              .attr('text-anchor', 'middle')
              .attr('font-size', LABEL_PX)
              .style('font-variant-numeric', 'tabular-nums')
              .style('pointer-events', 'none');
          return bar;
        })
        .attr('role', 'img')
        .attr(
          'aria-label',
          (entry) =>
            `${t.formats[entry.format]}, ${t.kLabel(entry.k)}: ${count(entry.flopPerCycleSm)} ${t.unit}`,
        )
        .attr('data-line-key', (entry) => kKey(entry.k))
        .attr('data-format', (entry) => entry.format)
        .attr('data-k', (entry) => entry.k)
        .attr('data-value', (entry) => entry.flopPerCycleSm);
      const geometry = (entry: MmaBestKEntry) => barX(x, entry, barsOf(entry.format));
      const fill = (entry: MmaBestKEntry) => colors.get(entry.k)!;
      bars
        .select('rect')
        .attr('x', (entry) => geometry(entry).x)
        .attr('width', (entry) => geometry(entry).width)
        .attr('y', (entry) => y(entry.flopPerCycleSm))
        .attr('height', (entry) => Math.max(0, base - y(entry.flopPerCycleSm)))
        .attr('fill', fill);

      // Bracket the inspected bar in the gap. Leave the top open so even a near-peak
      // measurement keeps its true height and the red marketed line stays legible.
      bars
        .selectAll<SVGGElement, MmaBestKEntry>('g.rubin-mma-selection')
        .data((entry) => (entry === reading ? [entry] : []))
        .join((enter) => {
          const bracket = enter
            .append('g')
            .attr('class', 'rubin-mma-selection')
            .attr('aria-hidden', 'true')
            .attr('pointer-events', 'none')
            .attr('fill', 'none')
            .attr('stroke-linejoin', 'round');
          bracket.append('path').attr('stroke', 'white').attr('stroke-width', 3);
          bracket.append('path').attr('stroke', 'var(--foreground)').attr('stroke-width', 1.5);
          return bracket;
        })
        .selectAll<SVGPathElement, MmaBestKEntry>('path')
        .attr('d', (entry) => {
          const { x: left, width } = geometry(entry);
          const top = y(entry.flopPerCycleSm) + 1;
          return `M${left - 1.5},${top}V${base + 1.5}H${left + width + 1.5}V${top}`;
        });

      const centre = (entry: MmaBestKEntry) => geometry(entry).x + geometry(entry).width / 2;
      const room = (entry: MmaBestKEntry) => geometry(entry).width - 4;
      const value = bars
        .select<SVGTextElement>('text.rubin-mma-bar-value')
        .attr('x', centre)
        .attr('y', (entry) => y(entry.flopPerCycleSm) + LABEL_INSET + LABEL_PX * 0.8)
        .attr('font-weight', 600)
        .style('fill', (entry) => contrastColors(fill(entry)))
        .text((entry) => count(Math.round(entry.flopPerCycleSm)));
      fitText(value, room);
      const k = bars
        .select<SVGTextElement>('text.rubin-mma-bar-k')
        .attr('x', centre)
        .attr('y', base - LABEL_INSET)
        .style('fill', (entry) => contrastColors(fill(entry)))
        .text((entry) => t.kLabel(entry.k));
      fitText(k, (entry) =>
        base - y(entry.flopPerCycleSm) > 3 * LABEL_PX + 2 * LABEL_INSET ? room(entry) : 0,
      );
      return bars.select<SVGRectElement>('rect');
    },
    [colors, marketedColor, t],
  );

  const barLabel = (entry: MmaBestKEntry) => `${t.formats[entry.format]} · ${t.kLabel(entry.k)}`;

  const tooltip = (entry: MmaBestKEntry) => {
    const marketed = marketedFlopPerCycleSm[entry.format];
    return {
      title: barLabel(entry),
      color: colors.get(entry.k)!,
      metrics: [
        { label: t.tooltip.rate, value: count(entry.flopPerCycleSm) },
        { label: t.tooltip.marketed, value: count(marketed) },
        {
          label: t.tooltip.ofMarketed,
          value: shareLabel(entry),
        },
        { label: t.tooltip.perGpu, value: `${perGpu(entry.flopPerCycleSm).toFixed(2)} PFLOP/s` },
        {
          label: t.tooltip.shape,
          value: t.tooltip.shapeValue(
            entry.ctaGroup,
            entry.m,
            entry.n,
            t.tooltip.sources[entry.source],
          ),
        },
        { label: t.tooltip.cycles, value: entry.cycPerMma.toFixed(2) },
      ],
      ...(entry.format === 'nvfp4-sparse' ? { summary: t.tooltip.sparseSummary } : {}),
    };
  };

  return (
    <div className="flex flex-col gap-4" role="group" aria-label={t.aria}>
      <UbenchxHub hardware="rubin" current={TEST} />
      <RubinColumnChart<MmaBestKEntry>
        chartId={CHART}
        test={TEST}
        entries={entries}
        view={view}
        groupLabel={(format) => t.formats[format as MmaFormat]}
        y={{ label: t.yLabel, domain: [0, 110_000], tickValues: Y_TICKS, tickFormat: count }}
        draw={draw}
        tooltip={tooltip}
        readout={(entry, shown, visible, inspect) => (
          <div className={styles.reading} role="status">
            <div className={styles.context}>
              <Select
                value={barKey(entry)}
                onValueChange={(key) => {
                  const selected = visible.find((bar) => barKey(bar) === key);
                  if (selected) inspect(selected);
                }}
              >
                <SelectTrigger
                  aria-label={`${t.inspect}, ${barLabel(entry)}`}
                  data-testid={`${CHART}-inspect`}
                  className="no-export max-w-full font-semibold"
                >
                  <SelectValue>{barLabel(entry)}</SelectValue>
                </SelectTrigger>
                <SelectContent collisionPadding={12} className={styles.choices}>
                  {visible.map((bar) => (
                    <SelectItem key={barKey(bar)} value={barKey(bar)}>
                      {barLabel(bar)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="export-only hidden text-sm font-semibold">{barLabel(entry)}</span>
              <span className="text-muted-foreground">{t.unit}</span>
            </div>
            <div className={styles.rate}>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2 rounded-xs"
                  style={{ background: colors.get(entry.k) }}
                />
                {t.measured}
              </span>{' '}
              <strong>{count(Math.round(entry.flopPerCycleSm))}</strong>
            </div>
            {shown.has(MARKETED) && (
              <>
                <div className={styles.rate}>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      aria-hidden="true"
                      className="w-3.5 border-t-2 border-dashed"
                      style={{ borderColor: marketedColor }}
                    />
                    {t.tooltip.marketed}
                  </span>{' '}
                  <strong>{count(marketedFlopPerCycleSm[entry.format])}</strong>
                </div>
                <div className={`${styles.rate} ${styles.share}`}>
                  <span className="text-muted-foreground">{t.tooltip.ofMarketed}</span>{' '}
                  <strong className="text-brand">{shareLabel(entry)}</strong>
                  <div aria-hidden="true" className={styles.scale}>
                    <span style={{ width: `${marketedShare(entry)}%` }} />
                  </div>
                </div>
              </>
            )}
            {entry.format === 'nvfp4-sparse' && (
              <p className="col-span-full mt-2 text-xs leading-5 text-muted-foreground">
                {t.tooltip.sparseSummary}
              </p>
            )}
            <div className={`no-export ${styles.keys}`} aria-hidden="true">
              {KS.filter((k) => shown.has(kKey(k))).map((k) => (
                <span key={k} className={entry.k === k ? 'font-semibold' : undefined}>
                  <span className="size-2 rounded-full" style={{ background: colors.get(k) }} />
                  {t.kLabel(k)}
                </span>
              ))}
            </div>
          </div>
        )}
        csv={() => ({
          headers: [
            'format',
            'k',
            'best_flops_per_cycle_per_sm',
            'marketed_flops_per_cycle_per_sm',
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
            marketedFlopPerCycleSm[entry.format],
            isaPeakFlopPerCycleSm(entry.k),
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
              <HeadingQualifier>Rubin SM107 · tcgen05.mma</HeadingQualifier>
            </Heading>
          </div>
        }
      />
    </div>
  );
}
