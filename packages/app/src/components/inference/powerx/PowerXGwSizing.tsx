'use client';

import { scaleLinear } from 'd3';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { InferenceData } from '@/components/inference/types';
import { RangeField } from '@/components/ui/range-field';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { track } from '@/lib/analytics/analytics';
import { overlayRunColor } from '@/lib/charts/overlay-run-style';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  buildSizingRows,
  defaultSizingRow,
  formatGain,
  formatGpuCount,
  formatTokPerMw,
  formatTokPerMwTick,
  parseSizingAt,
  parseSizingHeadroom,
  parseSizingMetric,
  resolveSizingAt,
  SIZING_CURVE_MARKS,
  SIZING_HEADROOM_MAX,
  SIZING_INTERACTIVITY_PRESETS,
  sizedGpusPerGw,
  sizingCurve,
  sizingOmittedLines,
  sortSizingRows,
  type SizingMetric,
  type SizingOmittedLine,
  type SizingRow,
} from '@/lib/power/gw-sizing';
import { readUrlParams, writeUrlParams } from '@/lib/routing/url-state';
import { useUnofficialRun } from '@/providers/unofficial-run-provider';

import { PowerBasisPill } from './PowerBasisPill';

export const SIZING_STRINGS = {
  en: {
    headline: (lo: string, hi: string) =>
      lo === hi
        ? `Sizing to measured power fits ${hi} more GPUs into a gigawatt, until headroom eats the gain`
        : `Sizing to measured power fits ${lo} to ${hi} more GPUs into a gigawatt, until headroom eats the gain`,
    headlineMixed: (hi: string, losers: number, total: number, h: number) =>
      `Sizing to measured power fits up to ${hi} more GPUs into a gigawatt; at ${h}% headroom, ${losers} of ${total} GPU lines gain nothing`,
    headlineNone: (h: number) =>
      `At ${h}% headroom, no GPU line fits more GPUs into a gigawatt than sizing at the rating`,
    fellBack: (picked: number, at: number) =>
      `No GPU line here was measured at ${picked} tok/s/user, so the panel reads at ${at}.`,
    omitted: (at: number, labels: string) => `Not measured at ${at} tok/s/user: ${labels}.`,
    omittedLine: ({ label, interactivityMin, interactivityMax }: SizingOmittedLine, at: number) =>
      at < interactivityMin
        ? `${label} (measured from ${Math.round(interactivityMin)} tok/s/user)`
        : at > interactivityMax
          ? `${label} (measured up to ${Math.round(interactivityMax)} tok/s/user)`
          : label,
    notMeasured: (at: number) => `No GPU line here was measured at ${at} tok/s/user`,
    title: 'Sizing to Measured Power',
    subtitle: (at: number, context: string) =>
      `Illustrative scenario: each GPU sized at its measured P90 power at ${at} tok/s/user${context ? `, ${context}` : ''}, against sizing at the GPU rating.`,
    readAt: 'Read at (tok/s/user)',
    headroom: 'Headroom above P90 (%)',
    barsTitle: (h: number) => `Sized at measured P90 power + ${h}% headroom`,
    p90Share: (pct: number) => `P90 = ${pct}% of rating`,
    barsAxis: 'More GPUs per GW than sizing at the rating',
    curveTitle: (label: string) => `${label}: the headroom decides the gain`,
    curveY: (label: string) => `${label} GPUs per GW of GPU power`,
    curveX: 'Headroom above measured P90 GPU power',
    noHeadroom: 'No headroom',
    atHeadroom: (h: number) => `${h}% headroom`,
    rating: (watts: string, gpus: string) => `Sized at the ${watts} W rating: ${gpus}`,
    ratingShort: (gpus: string) => `Rating: ${gpus}`,
    breakEven: (h: number) => `Break-even at ${h}% headroom`,
    pick: 'Click a bar to follow that GPU on the right.',
    empty: (at: number) =>
      `No GPU line in this view was measured at ${at} tok/s/user. Pick another Read at.`,
    row: (label: string, pct: number, gain: string, from: string, to: string) =>
      `${label}: P90 ${pct}% of rating, ${gain} GPUs per GW (${from} to ${to}).`,
    footer: (at: number) =>
      `Source: SemiAnalysis InferenceX PowerX. P90 = 90th percentile of measured GPU power per GPU across the deployment over the serving window, read at ${at} tok/s/user along each GPU's optimal points. GPU power only; servers, network and cooling excluded. Not a recommendation to oversubscribe without power capping and peak management.`,

    show: 'Show',
    showGpus: 'GPUs per GW',
    showTput: 'Tokens per MW',
    headlineTput: (lo: string, hi: string, at: number) =>
      lo === hi
        ? `Sized to measured power, a megawatt of GPU power serves ${hi} tok/s at ${at} tok/s/user`
        : `Sized to measured power, a megawatt of GPU power serves ${lo} to ${hi} tok/s at ${at} tok/s/user`,
    barsTitleTput: (h: number) =>
      `Token throughput per MW, sized at measured P90 power + ${h}% headroom`,
    pickTput: 'Ticks mark sizing at the rating. Click a bar to follow that GPU on the right.',
    barsAxisTput: 'Total tok/s per MW of GPU power',
    ratingTick: (value: string, gain: string) => `rating ${value} · ${gain}`,
    noTput: 'no throughput',
    curveTitleTput: (label: string) => `${label}: tokens per MW by headroom`,
    curveYTput: (label: string) => `${label} total tok/s per MW of GPU power`,
    rowTput: (label: string, sized: string, rating: string, gain: string) =>
      `${label}: ${sized} tok/s per MW sized to measured power, ${rating} at the rating (${gain}).`,
    footerTput: (at: number) =>
      ` Tokens per MW = total (input + output) tok/s per GPU at ${at} tok/s/user × GPUs per MW of GPU power.`,
  },
  zh: {
    headline: (lo: string, hi: string) =>
      lo === hi
        ? `按实测功耗规划，每 GW 可多容纳 ${hi} 的 GPU，直至余量抵消增益`
        : `按实测功耗规划，每 GW 可多容纳 ${lo} 至 ${hi} 的 GPU，直至余量抵消增益`,
    headlineMixed: (hi: string, losers: number, total: number, h: number) =>
      `按实测功耗规划，每 GW 最多可多容纳 ${hi} 的 GPU；在 ${h}% 余量下，${total} 条 GPU 曲线中有 ${losers} 条没有增益`,
    headlineNone: (h: number) => `在 ${h}% 余量下，没有 GPU 曲线能比按额定值规划多容纳 GPU`,
    fellBack: (picked: number, at: number) =>
      `当前没有 GPU 曲线在 ${picked} tok/s/user 处有实测数据，面板改为在 ${at} 处读取。`,
    omitted: (at: number, labels: string) => `未在 ${at} tok/s/user 处实测：${labels}。`,
    omittedLine: ({ label, interactivityMin, interactivityMax }: SizingOmittedLine, at: number) =>
      at < interactivityMin
        ? `${label}（实测自 ${Math.round(interactivityMin)} tok/s/user 起）`
        : at > interactivityMax
          ? `${label}（实测至 ${Math.round(interactivityMax)} tok/s/user）`
          : label,
    notMeasured: (at: number) => `当前没有 GPU 曲线在 ${at} tok/s/user 处有实测数据`,
    title: '按实测功耗规划',
    subtitle: (at: number, context: string) =>
      `示意场景：每个 GPU 按其在 ${at} tok/s/user 下的实测 P90 功耗规划${context ? `（${context}）` : ''}，对比按 GPU 额定值规划。`,
    readAt: '读取点（tok/s/user）',
    headroom: 'P90 之上余量（%）',
    barsTitle: (h: number) => `按实测 P90 功耗 + ${h}% 余量规划`,
    p90Share: (pct: number) => `P90 = 额定值的 ${pct}%`,
    barsAxis: '相对按额定值规划，每 GW 多容纳的 GPU',
    curveTitle: (label: string) => `${label}：余量决定增益`,
    curveY: (label: string) => `每 GW GPU 功耗可容纳的 ${label} 数`,
    curveX: '实测 P90 GPU 功耗之上的余量',
    noHeadroom: '无余量',
    atHeadroom: (h: number) => `${h}% 余量`,
    rating: (watts: string, gpus: string) => `按 ${watts} W 额定值规划：${gpus}`,
    ratingShort: (gpus: string) => `额定值：${gpus}`,
    breakEven: (h: number) => `${h}% 余量时持平`,
    pick: '点击横条，在右侧查看该 GPU。',
    empty: (at: number) =>
      `当前视图中没有 GPU 曲线在 ${at} tok/s/user 处有实测数据，请换一个读取点。`,
    row: (label: string, pct: number, gain: string, from: string, to: string) =>
      `${label}：P90 为额定值的 ${pct}%，每 GW GPU 数 ${gain}（${from} 至 ${to}）。`,
    footer: (at: number) =>
      `来源：SemiAnalysis InferenceX PowerX。P90 = 部署在服务窗口内每 GPU 实测功耗的第 90 百分位，沿各 GPU 最优点在 ${at} tok/s/user 处读取。仅 GPU 功耗，不含服务器、网络与散热。不构成在无功率封顶与峰值管理时超额配置的建议。`,

    show: '显示',
    showGpus: '每 GW GPU 数',
    showTput: '每 MW token 数',
    headlineTput: (lo: string, hi: string, at: number) =>
      lo === hi
        ? `按实测功耗规划，每兆瓦 GPU 功耗在 ${at} tok/s/user 下可提供 ${hi} tok/s`
        : `按实测功耗规划，每兆瓦 GPU 功耗在 ${at} tok/s/user 下可提供 ${lo} 至 ${hi} tok/s`,
    barsTitleTput: (h: number) => `每 MW token 吞吐量，按实测 P90 功耗 + ${h}% 余量规划`,
    pickTput: '刻度线为按额定值规划的结果。点击横条，在右侧查看该 GPU。',
    barsAxisTput: '每兆瓦 GPU 功耗的总 tok/s',
    ratingTick: (value: string, gain: string) => `额定值 ${value} · ${gain}`,
    noTput: '无吞吐量数据',
    curveTitleTput: (label: string) => `${label}：不同余量下的每 MW token 数`,
    curveYTput: (label: string) => `${label} 每兆瓦 GPU 功耗的总 tok/s`,
    rowTput: (label: string, sized: string, rating: string, gain: string) =>
      `${label}：按实测功耗规划每 MW ${sized} tok/s，按额定值规划 ${rating}（${gain}）。`,
    footerTput: (at: number) =>
      `每 MW token 数 = 在 ${at} tok/s/user 下每 GPU 的总（输入 + 输出）tok/s × 每兆瓦 GPU 功耗可容纳的 GPU 数。`,
  },
} as const;

type Strings = (typeof SIZING_STRINGS)[keyof typeof SIZING_STRINGS];

/** The bar axis: 0 to +50% at least, widened in steps of 10 to the largest gain or loss. */
export function sizingBarAxis(rows: readonly Pick<SizingRow, 'gainPercent'>[]): {
  min: number;
  max: number;
  ticks: number[];
} {
  const gains = rows.map((row) => row.gainPercent);
  const top = Math.max(50, Math.ceil(Math.max(0, ...gains) / 10) * 10);
  const bottom = Math.min(0, Math.floor(Math.min(0, ...gains) / 10) * 10);
  const step = top - bottom > 80 ? 20 : 10;
  // Both ends land on a tick, so the negative side is labeled whatever the step.
  const min = Math.floor(bottom / step) * step;
  const max = Math.ceil(top / step) * step;
  const ticks: number[] = [];
  for (let tick = min; tick <= max; tick += step) ticks.push(tick);
  return { min, max, ticks };
}

/** The curve's headroom span: 0 to 60%, or past the break-even point when it lies beyond. */
export function sizingCurveSpan(breakEvenHeadroomPercent: number): number {
  if (breakEvenHeadroomPercent < SIZING_HEADROOM_MAX - 5) return SIZING_HEADROOM_MAX;
  return Math.min(200, Math.ceil(breakEvenHeadroomPercent / 10) * 10 + 10);
}

/**
 * Headroom values marked on the curve: 0 / 10 / 25 / 50 and the chosen headroom, inside the
 * span. A standard mark within 4 points of the chosen one gives way so labels do not stack.
 */
export function sizingCurveMarks(headroom: number, span: number): number[] {
  const marks: number[] = SIZING_CURVE_MARKS.filter(
    (mark) => mark <= span && (mark === headroom || Math.abs(mark - headroom) >= 4),
  );
  if (!marks.includes(headroom)) marks.push(headroom);
  return marks.toSorted((a, b) => a - b);
}

/**
 * The headline over the official rows (all rows when only overlays remain): the gain range
 * when every line gains, else the best gain and how many lines gain nothing.
 */
export function sizingHeadline(rows: readonly SizingRow[], headroom: number, t: Strings): string {
  const official = rows.filter((row) => row.runIndex === undefined);
  const gains = (official.length > 0 ? official : rows).map((row) => Math.round(row.gainPercent));
  const lo = Math.min(...gains);
  const hi = Math.max(...gains);
  if (hi <= 0) return t.headlineNone(headroom);
  if (lo <= 0)
    return t.headlineMixed(
      `${hi}%`,
      gains.filter((gain) => gain <= 0).length,
      gains.length,
      headroom,
    );
  return t.headline(`${lo}%`, `${hi}%`);
}

/** The throughput headline over the official rows (all rows when only overlays remain). */
export function sizingThroughputHeadline(
  rows: readonly SizingRow[],
  at: number,
  t: Strings,
): string | null {
  const official = rows.filter((row) => row.runIndex === undefined);
  const values = (official.length > 0 ? official : rows)
    .map((row) => row.tpPerMw)
    .filter((value): value is number => value !== null);
  if (values.length === 0) return null;
  return t.headlineTput(
    formatTokPerMw(Math.min(...values)),
    formatTokPerMw(Math.max(...values)),
    at,
  );
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    setWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const rowColor = (row: SizingRow) =>
  row.runIndex === undefined ? undefined : overlayRunColor(row.runIndex);

function SizingBars({
  rows,
  selectedKey,
  onSelect,
  t,
}: {
  rows: readonly SizingRow[];
  selectedKey: string | undefined;
  onSelect: (row: SizingRow) => void;
  t: Strings;
}) {
  const axis = sizingBarAxis(rows);
  // The right gutter keeps the gain and the GPU counts inside the card.
  const at = (value: number) =>
    `calc((100% - 6.5rem) * ${(value - axis.min) / (axis.max - axis.min)})`;
  const grid = axis.ticks.map((tick) => (
    <span
      key={tick}
      className={`absolute inset-y-0 ${tick === 0 ? 'w-0.5 -translate-x-1/2 bg-foreground/70' : 'w-px bg-border/60'}`}
      style={{ left: at(tick) }}
    />
  ));
  return (
    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)]">
      {rows.map((row) => {
        const selected = row.key === selectedKey;
        const color = rowColor(row);
        const gain = formatGain(row.gainPercent);
        const from = formatGpuCount(row.gpusPerGwAtRating);
        const to = formatGpuCount(row.gpusPerGw);
        const start = Math.min(0, row.gainPercent);
        const end = Math.max(0, row.gainPercent);
        return (
          <button
            key={row.key}
            type="button"
            className="grid cursor-pointer items-center rounded-sm py-1 text-left sm:col-span-2 sm:grid-cols-subgrid hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-pressed={selected}
            aria-label={t.row(row.label, Math.round(row.p90PercentTdp), gain, from, to)}
            data-testid="powerx-gw-sizing-row"
            data-selected={selected || undefined}
            data-run-index={row.runIndex}
            onClick={() => onSelect(row)}
          >
            <span className="leading-tight sm:max-w-52 sm:text-right">
              <span
                className={`block text-xs break-words sm:text-sm ${selected ? 'font-semibold text-foreground' : 'text-foreground/90'}`}
              >
                {row.label}
              </span>
              <span className="ml-2 inline text-2xs text-muted-foreground tabular-nums sm:ml-0 sm:block sm:text-xs">
                {t.p90Share(Math.round(row.p90PercentTdp))}
              </span>
            </span>
            <span className="relative block h-9 sm:h-10">
              {grid}
              <span
                className={`absolute top-1/2 h-5 -translate-y-1/2 rounded-sm sm:h-6 ${
                  color ? '' : selected ? 'bg-blue-500' : 'bg-[#c9d3e8] dark:bg-[#2e3f63]'
                }`}
                style={{
                  left: at(start),
                  width: `calc(${at(end)} - ${at(start)})`,
                  ...(color ? { backgroundColor: color, opacity: selected ? 1 : 0.55 } : {}),
                }}
              />
              <span
                className="absolute top-1/2 ml-1.5 -translate-y-1/2 leading-tight whitespace-nowrap tabular-nums"
                style={{ left: at(end) }}
              >
                <span className="block text-xs font-semibold sm:text-sm">{gain}</span>
                <span className="block text-2xs text-muted-foreground sm:text-xs">
                  {from} → {to}
                </span>
              </span>
            </span>
          </button>
        );
      })}
      <span className="hidden sm:block" />
      <div className="relative mt-1 h-4 text-2xs text-muted-foreground tabular-nums sm:text-xs">
        {axis.ticks.map((tick) => (
          <span
            key={tick}
            className={`absolute -translate-x-1/2 ${Math.abs(tick) % 20 === 10 ? 'hidden sm:inline' : ''}`}
            style={{ left: at(tick) }}
          >
            {tick === 0 ? '0' : formatGain(tick)}
          </span>
        ))}
      </div>
      <span className="hidden sm:block" />
      <p className="mt-1 text-2xs text-muted-foreground sm:text-xs">{t.barsAxis}</p>
    </div>
  );
}

/** Throughput bars: sized tok/s per MW from zero, with a tick at the rating's value. */
function ThroughputBars({
  rows,
  selectedKey,
  onSelect,
  t,
}: {
  rows: readonly SizingRow[];
  selectedKey: string | undefined;
  onSelect: (row: SizingRow) => void;
  t: Strings;
}) {
  const top = Math.max(
    1,
    ...rows.map((row) => Math.max(row.tpPerMw ?? 0, row.tpPerMwAtRating ?? 0)),
  );
  const scale = scaleLinear().domain([0, top]).nice(4);
  const max = scale.domain()[1];
  const ticks = scale.ticks(4);
  // The right gutter keeps the value and the rating inside the card.
  const at = (value: number) => `calc((100% - 7.5rem) * ${value / max})`;
  const grid = ticks.map((tick) => (
    <span
      key={tick}
      className={`absolute inset-y-0 ${tick === 0 ? 'w-0.5 -translate-x-1/2 bg-foreground/70' : 'w-px bg-border/60'}`}
      style={{ left: at(tick) }}
    />
  ));
  return (
    <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)]">
      {rows.map((row) => {
        const selected = row.key === selectedKey;
        const color = rowColor(row);
        const sized = row.tpPerMw;
        const rating = row.tpPerMwAtRating;
        const sizedText = sized === null ? '' : formatTokPerMw(sized);
        const ratingText = rating === null ? '' : formatTokPerMw(rating);
        const gain = formatGain(row.gainPercent);
        return (
          <button
            key={row.key}
            type="button"
            className="grid cursor-pointer items-center rounded-sm py-1 text-left sm:col-span-2 sm:grid-cols-subgrid hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-pressed={selected}
            aria-label={
              sized === null
                ? `${row.label}: ${t.noTput}`
                : t.rowTput(row.label, sizedText, ratingText, gain)
            }
            data-testid="powerx-gw-sizing-row"
            data-selected={selected || undefined}
            data-run-index={row.runIndex}
            onClick={() => onSelect(row)}
          >
            <span className="leading-tight sm:max-w-52 sm:text-right">
              <span
                className={`block text-xs break-words sm:text-sm ${selected ? 'font-semibold text-foreground' : 'text-foreground/90'}`}
              >
                {row.label}
              </span>
              <span className="ml-2 inline text-2xs text-muted-foreground tabular-nums sm:ml-0 sm:block sm:text-xs">
                {t.p90Share(Math.round(row.p90PercentTdp))}
              </span>
            </span>
            <span className="relative block h-9 sm:h-10">
              {grid}
              {sized !== null && (
                <span
                  className={`absolute top-1/2 h-5 -translate-y-1/2 rounded-sm sm:h-6 ${
                    color ? '' : selected ? 'bg-blue-500' : 'bg-[#c9d3e8] dark:bg-[#2e3f63]'
                  }`}
                  style={{
                    left: at(0),
                    width: at(sized),
                    ...(color ? { backgroundColor: color, opacity: selected ? 1 : 0.55 } : {}),
                  }}
                />
              )}
              {rating !== null && (
                <span
                  className="absolute top-1/2 h-7 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-foreground/80 sm:h-8"
                  style={{ left: at(rating) }}
                  data-testid="powerx-gw-sizing-rating-tick"
                />
              )}
              <span
                className="absolute top-1/2 ml-1.5 -translate-y-1/2 leading-tight whitespace-nowrap tabular-nums"
                style={{ left: at(Math.max(sized ?? 0, rating ?? 0)) }}
              >
                <span className="block text-xs font-semibold sm:text-sm">
                  {sized === null ? t.noTput : sizedText}
                </span>
                {rating !== null && (
                  <span className="block text-2xs text-muted-foreground sm:text-xs">
                    {t.ratingTick(ratingText, gain)}
                  </span>
                )}
              </span>
            </span>
          </button>
        );
      })}
      <span className="hidden sm:block" />
      <div className="relative mt-1 h-4 text-2xs text-muted-foreground tabular-nums sm:text-xs">
        {ticks.map((tick) => (
          <span key={tick} className="absolute -translate-x-1/2" style={{ left: at(tick) }}>
            {tick === 0 ? '0' : formatTokPerMwTick(tick)}
          </span>
        ))}
      </div>
      <span className="hidden sm:block" />
      <p className="mt-1 text-2xs text-muted-foreground sm:text-xs">{t.barsAxisTput}</p>
    </div>
  );
}

const MARGIN = { top: 18, right: 18, bottom: 30, left: 50 };

function SizingCurve({
  row,
  headroom,
  metric,
  t,
}: {
  row: SizingRow;
  headroom: number;
  metric: SizingMetric;
  t: Strings;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const height = width < 420 ? 250 : 330;
  const span = sizingCurveSpan(row.breakEvenHeadroomPercent);
  // Throughput is GPUs per GW × tok/s per GPU ÷ 1,000 MW per GW: the same curve, rescaled.
  const tput = metric === 'tput' && row.tpPerGpu !== null;
  const factor = tput ? (row.tpPerGpu ?? 0) / 1000 : 1;
  const format = tput ? formatTokPerMw : formatGpuCount;
  const formatTick = tput ? formatTokPerMwTick : formatGpuCount;
  const curve = sizingCurve(row.p90Watts, span, span).map((p) => ({
    headroomPercent: p.headroomPercent,
    gpusPerGw: p.gpusPerGw * factor,
  }));
  const sizedAt = (h: number) => sizedGpusPerGw(row.p90Watts, h) * factor;
  const rating = row.gpusPerGwAtRating * factor;
  const lo = Math.min(rating, curve.at(-1)?.gpusPerGw ?? rating) * 0.9;
  const hi = Math.max(rating, curve[0].gpusPerGw) * 1.06;
  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const x = scaleLinear().domain([0, span]).range([0, plotW]);
  const y = scaleLinear().domain([lo, hi]).nice(5).range([plotH, 0]);
  const color = rowColor(row) ?? 'var(--color-blue-500)';
  const narrow = plotW < 360;
  const path = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.headroomPercent)},${y(p.gpusPerGw)}`)
    .join('');
  const breakEven = row.breakEvenHeadroomPercent;
  const gainEnd = Math.min(Math.max(0, breakEven), span);
  const area =
    gainEnd > 0
      ? `${curve
          .filter((p) => p.headroomPercent <= gainEnd)
          .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.headroomPercent)},${y(p.gpusPerGw)}`)
          .join(
            '',
          )}L${x(gainEnd)},${y(sizedAt(gainEnd))}L${x(gainEnd)},${y(rating)}L${x(0)},${y(rating)}Z`
      : '';
  const marks = sizingCurveMarks(headroom, span);
  const yRating = y(rating);
  const label = row.label;
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-2xs text-muted-foreground sm:text-xs">
        {tput ? t.curveYTput(label) : t.curveY(label)}
      </p>
      <div ref={ref} className="w-full" data-testid="powerx-gw-sizing-curve">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${t.curveTitle(label)}. ${t.breakEven(Math.round(breakEven))}.`}
            className="block overflow-visible text-foreground"
          >
            <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
              {y.ticks(5).map((tick) => (
                <g key={tick} transform={`translate(0,${y(tick)})`}>
                  <line x2={plotW} className="stroke-border/60" />
                  <text
                    x={-8}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-muted-foreground text-2xs tabular-nums sm:text-xs"
                  >
                    {formatTick(tick)}
                  </text>
                </g>
              ))}
              {x.ticks(Math.min(7, span / 10)).map((tick) => (
                <text
                  key={tick}
                  x={x(tick)}
                  y={plotH + 16}
                  textAnchor="middle"
                  className="fill-muted-foreground text-2xs tabular-nums sm:text-xs"
                >
                  {tick}%
                </text>
              ))}
              {area && <path d={area} fill={color} fillOpacity={0.16} />}
              <line
                x2={plotW}
                y1={yRating}
                y2={yRating}
                className="stroke-foreground/70"
                strokeWidth={1.5}
                strokeDasharray="5 4"
              />
              <text
                x={6}
                y={yRating - 7}
                className="fill-foreground/80 text-2xs font-medium tabular-nums sm:text-xs"
              >
                {narrow
                  ? t.ratingShort(format(rating))
                  : t.rating(row.tdpWatts.toLocaleString('en-US'), format(rating))}
              </text>
              <path d={path} fill="none" stroke={color} strokeWidth={2.5} />
              {breakEven > 0 && breakEven <= span && (
                <g data-testid="powerx-gw-sizing-breakeven">
                  <circle
                    cx={x(breakEven)}
                    cy={yRating}
                    r={5}
                    className="fill-background"
                    stroke={color}
                    strokeWidth={2}
                  />
                  <text
                    x={x(breakEven) - 9}
                    y={yRating + 17}
                    textAnchor="end"
                    className="fill-foreground/80 text-2xs font-medium sm:text-xs"
                  >
                    {t.breakEven(Math.round(breakEven))}
                  </text>
                </g>
              )}
              {marks.map((mark) => {
                const gpus = sizedAt(mark);
                const above = gpus >= rating;
                const cx = x(mark);
                const cy = y(gpus);
                const chosen = mark === headroom;
                const anchor = above ? 'start' : 'end';
                const tx = above ? cx + 8 : cx - 6;
                const gain = formatGain((gpus / rating - 1) * 100);
                return (
                  <g key={mark} data-testid="powerx-gw-sizing-mark" data-headroom={mark}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={chosen ? 5.5 : 4}
                      fill={color}
                      className="stroke-background"
                      strokeWidth={2}
                    />
                    <text
                      x={tx}
                      y={above ? cy - 22 : cy + 16}
                      textAnchor={anchor}
                      className={`text-2xs sm:text-xs ${chosen ? 'fill-foreground font-semibold' : 'fill-muted-foreground'}`}
                    >
                      {mark === 0 ? t.noHeadroom : t.atHeadroom(mark)}
                    </text>
                    <text
                      x={tx}
                      y={above ? cy - 8 : cy + 30}
                      textAnchor={anchor}
                      className={`text-2xs tabular-nums sm:text-xs ${chosen ? 'fill-foreground font-semibold' : 'fill-foreground/80'}`}
                    >
                      {format(gpus)} ({gain})
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>
      <p className="text-center text-2xs text-muted-foreground sm:text-xs">{t.curveX}</p>
    </div>
  );
}

/**
 * Under the headroom table on Power draw shown as % of TDP: how many more GPUs a gigawatt of
 * GPU power holds when each GPU is budgeted at its measured P90 draw plus headroom instead of
 * its rating (bars), and how the headroom erodes the gain for one GPU (curve).
 */
export function PowerXGwSizing({
  points,
  overlayPoints,
  contextLabel,
}: {
  points: readonly InferenceData[];
  overlayPoints?: readonly InferenceData[];
  contextLabel?: string;
}) {
  const locale = useLocale();
  const t = SIZING_STRINGS[locale];
  const { runIndexByUrl, unofficialRunInfos } = useUnofficialRun();
  const [pickedAt, setPickedAt] = useState(() => parseSizingAt(readUrlParams().i_szat));
  const [headroom, setHeadroom] = useState(() => parseSizingHeadroom(readUrlParams().i_szhr));
  const [headroomDraft, setHeadroomDraft] = useState<string | null>(null);
  const [picked, setPicked] = useState(() => readUrlParams().i_szgpu || undefined);
  const [metric, setMetric] = useState<SizingMetric>(() =>
    parseSizingMetric(readUrlParams().i_szmetric),
  );
  const overlay = useMemo(
    () =>
      overlayPoints && overlayPoints.length > 0
        ? { points: overlayPoints, runIndexByUrl, runInfos: unofficialRunInfos }
        : undefined,
    [overlayPoints, runIndexByUrl, unofficialRunInfos],
  );
  // A Read at no line covers would empty the panel: presets without a line are disabled, and
  // a pick from a share link or another model reads at the nearest covered preset instead.
  const covered = useMemo(() => {
    const cache = new Map<number, boolean>();
    return (x: number) => {
      let hit = cache.get(x);
      if (hit === undefined) {
        hit = buildSizingRows(points, { interactivity: x, headroomPercent: 0 }, overlay).length > 0;
        cache.set(x, hit);
      }
      return hit;
    };
  }, [points, overlay]);
  const { interactivity: at, fellBack } = resolveSizingAt(pickedAt, covered);
  const rows = useMemo(
    () =>
      sortSizingRows(
        buildSizingRows(points, { interactivity: at, headroomPercent: headroom }, overlay),
        metric,
      ),
    [points, overlay, at, headroom, metric],
  );
  const omitted = useMemo(
    () => (rows.length > 0 ? sizingOmittedLines(points, at, overlay) : []),
    [points, overlay, at, rows.length],
  );
  const selected = defaultSizingRow(rows, picked);
  const changeAt = (next: number) => {
    setPickedAt(next);
    writeUrlParams({ i_szat: String(next) });
    track('inference_powerx_sizing_changed', { control: 'read_at', at: next });
  };
  const changeMetric = (next: SizingMetric) => {
    setMetric(next);
    writeUrlParams({ i_szmetric: next === 'tput' ? 'tput' : '' });
    track('inference_powerx_sizing_changed', { control: 'metric', metric: next });
  };
  const changeHeadroom = (next: number) => {
    setHeadroom(next);
    writeUrlParams({ i_szhr: String(next) });
  };
  // Typing keeps a draft, so clearing the field to type a new value does not snap it back.
  const commitHeadroomDraft = () => {
    if (headroomDraft === null) return;
    setHeadroomDraft(null);
    if (headroomDraft.trim() === '' || !Number.isFinite(Number(headroomDraft))) return;
    const next = parseSizingHeadroom(headroomDraft);
    if (next === headroom) return;
    changeHeadroom(next);
    track('inference_powerx_sizing_changed', { control: 'headroom', headroom: next });
  };
  const select = (row: SizingRow) => {
    setPicked(row.key);
    writeUrlParams({ i_szgpu: row.key });
    track('inference_powerx_sizing_changed', { control: 'gpu', gpu: row.hwKey });
  };
  return (
    <section
      className="mt-6 min-w-0 space-y-4 border-t border-border/60 px-1 pt-5"
      data-testid="powerx-gw-sizing"
    >
      <div className="space-y-1">
        <h3 className="flex flex-wrap items-center gap-x-1.5 text-base font-semibold text-balance">
          {rows.length === 0
            ? t.title
            : metric === 'tput'
              ? (sizingThroughputHeadline(rows, at, t) ?? sizingHeadline(rows, headroom, t))
              : sizingHeadline(rows, headroom, t)}
          <PowerBasisPill tag="gpu" />
        </h3>
        <p className="text-xs text-muted-foreground sm:text-sm">
          {t.subtitle(at, contextLabel ?? '')}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t.show}</p>
          <SegmentedToggle<SizingMetric>
            value={metric}
            ariaLabel={t.show}
            role="group"
            testId="powerx-gw-sizing-metric"
            onValueChange={changeMetric}
            options={[
              { value: 'gpus', label: t.showGpus, testId: 'powerx-gw-sizing-metric-gpus' },
              { value: 'tput', label: t.showTput, testId: 'powerx-gw-sizing-metric-tput' },
            ]}
          />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t.readAt}</p>
          <SegmentedToggle<string>
            value={String(at)}
            ariaLabel={t.readAt}
            role="group"
            testId="powerx-gw-sizing-at"
            buttonClassName="tabular-nums"
            onValueChange={(next) => changeAt(Number(next))}
            options={SIZING_INTERACTIVITY_PRESETS.map((option) => ({
              value: String(option),
              label: String(option),
              disabled: !covered(option),
              title: covered(option) ? undefined : t.notMeasured(option),
              testId: `powerx-gw-sizing-at-${option}`,
            }))}
          />
        </div>
        <div className="min-w-56 flex-[1_1_16rem] space-y-1.5 sm:max-w-sm">
          <p className="text-xs font-medium text-muted-foreground">{t.headroom}</p>
          <RangeField
            label={t.headroom}
            min={0}
            max={SIZING_HEADROOM_MAX}
            value={headroom}
            compact
            sliderTestId="powerx-gw-sizing-headroom"
            onSliderChange={(next) => {
              setHeadroomDraft(null);
              changeHeadroom(next);
            }}
            onSliderCommit={() =>
              track('inference_powerx_sizing_changed', { control: 'headroom', headroom })
            }
            input={{
              value: headroomDraft ?? String(headroom),
              max: SIZING_HEADROOM_MAX,
              onChange: (event) => setHeadroomDraft(event.target.value),
              onBlur: commitHeadroomDraft,
              onKeyDown: (event) => {
                if (event.key === 'Enter') commitHeadroomDraft();
              },
              className: 'tabular-nums',
              'data-testid': 'powerx-gw-sizing-headroom-input',
            }}
          />
        </div>
      </div>
      {(fellBack || omitted.length > 0) && (
        <p className="text-xs text-muted-foreground" data-testid="powerx-gw-sizing-note">
          {fellBack && t.fellBack(pickedAt, at)}
          {fellBack && omitted.length > 0 && ' '}
          {omitted.length > 0 &&
            t.omitted(at, omitted.map((line) => t.omittedLine(line, at)).join(', '))}
        </p>
      )}
      {rows.length === 0 || !selected ? (
        <p className="text-sm text-muted-foreground">{t.empty(at)}</p>
      ) : (
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            <div>
              <h4 className="text-sm font-semibold">
                {metric === 'tput' ? t.barsTitleTput(headroom) : t.barsTitle(headroom)}
              </h4>
              <p className="text-2xs text-muted-foreground sm:text-xs">
                {metric === 'tput' ? t.pickTput : t.pick}
              </p>
            </div>
            {metric === 'tput' ? (
              <ThroughputBars rows={rows} selectedKey={selected.key} onSelect={select} t={t} />
            ) : (
              <SizingBars rows={rows} selectedKey={selected.key} onSelect={select} t={t} />
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <h4 className="text-sm font-semibold">
              {metric === 'tput' && selected.tpPerGpu !== null
                ? t.curveTitleTput(selected.label)
                : t.curveTitle(selected.label)}
            </h4>
            <SizingCurve row={selected} headroom={headroom} metric={metric} t={t} />
          </div>
        </div>
      )}
      <p className="text-2xs leading-relaxed text-muted-foreground sm:text-xs">
        {t.footer(at)}
        {metric === 'tput' && t.footerTput(at)}
      </p>
    </section>
  );
}
