import type { InferenceData } from '@/components/inference/types';

import { buildHeadroomRows } from './headroom';

/**
 * Sizing a power budget to measured GPU power (PowerX): how many GPUs a gigawatt of
 * GPU power holds when each GPU is budgeted at its measured P90 draw plus a headroom
 * margin, against budgeting each GPU at its TDP rating. GPU power only: servers,
 * network and cooling are outside the budget.
 *
 *   GPUs per GW at the rating   = 1 GW ÷ TDP
 *   GPUs per GW at measured P90 = 1 GW ÷ (P90 × (1 + headroom))
 *   gain                        = TDP ÷ (P90 × (1 + headroom)) − 1
 *   break-even headroom         = TDP ÷ P90 − 1
 *
 * Token throughput for the same budget, per MW of GPU power, with tok/s per GPU read at the
 * same interactivity (total tokens, input + output):
 *
 *   tok/s per MW at the rating   = tok/s per GPU × 1 MW ÷ TDP
 *   tok/s per MW at measured P90 = tok/s per GPU × 1 MW ÷ (P90 × (1 + headroom))
 *
 * Per GPU line the gain matches the GPU-count gain; across lines it ranks how much work a
 * megawatt does, not how many GPUs it holds.
 */
export const GW_WATTS = 1e9;
export const MW_WATTS = 1e6;

export const SIZING_DEFAULT_INTERACTIVITY = 150;
export const SIZING_DEFAULT_HEADROOM = 10;
/** Headroom percentages marked on the curve, besides the selected one. */
export const SIZING_CURVE_MARKS = [0, 10, 25, 50] as const;

export const gpusPerGw = (watts: number) => GW_WATTS / watts;

/** What the panel plots: GPUs per GW (`gpus`) or token throughput per MW (`tput`). */
export type SizingMetric = 'gpus' | 'tput';

/** Total tok/s that a MW of GPU power serves with each GPU budgeted at `watts`. */
export const tokPerSecPerMw = (tpPerGpu: number, watts: number) => (tpPerGpu * MW_WATTS) / watts;

export interface SizingRow {
  key: string;
  hwKey: string;
  precision: string;
  label: string;
  runIndex?: number;
  tdpWatts: number;
  /** Measured P90 GPU W per GPU, read at the sizing interactivity. */
  p90Watts: number;
  /** P90 ÷ TDP, in percent. */
  p90PercentTdp: number;
  gpusPerGwAtRating: number;
  /** At P90 × (1 + headroom). */
  gpusPerGw: number;
  /** More GPUs per GW than sizing at the rating, in percent (negative: fewer). */
  gainPercent: number;
  /** The headroom at which sizing to P90 holds as many GPUs as the rating. */
  breakEvenHeadroomPercent: number;
  /** Total tok/s per GPU at the sizing interactivity; null when the line has none. */
  tpPerGpu: number | null;
  /** Total tok/s per MW of GPU power, each GPU sized at its rating. */
  tpPerMwAtRating: number | null;
  /** Total tok/s per MW of GPU power, each GPU sized at P90 × (1 + headroom). */
  tpPerMw: number | null;
}

/** GPUs per GW for a line sized at `p90Watts × (1 + headroomPercent / 100)`. */
export function sizedGpusPerGw(p90Watts: number, headroomPercent: number): number {
  return gpusPerGw(p90Watts * (1 + headroomPercent / 100));
}

/**
 * One row per chip line covering `interactivity` (P90 read on the chart's own
 * interpolation, never extrapolated), ordered by gain, largest first. Overlay rows
 * follow the same order after the official ones.
 */
export function buildSizingRows(
  points: readonly InferenceData[],
  { interactivity, headroomPercent }: { interactivity: number; headroomPercent: number },
  overlay?: Parameters<typeof buildHeadroomRows>[1],
): SizingRow[] {
  const rows = buildHeadroomRows(points, overlay, [interactivity]).flatMap((row) => {
    const cell = row.cells[0];
    if (!cell) return [];
    const gpusPerGwAtRating = gpusPerGw(row.tdpWatts);
    const sized = sizedGpusPerGw(cell.p90Watts, headroomPercent);
    return [
      {
        key: row.key,
        hwKey: row.hwKey,
        precision: row.precision,
        label: row.label,
        ...(row.runIndex === undefined ? {} : { runIndex: row.runIndex }),
        tdpWatts: row.tdpWatts,
        p90Watts: cell.p90Watts,
        p90PercentTdp: cell.percentTdpP90,
        gpusPerGwAtRating,
        gpusPerGw: sized,
        gainPercent: (sized / gpusPerGwAtRating - 1) * 100,
        breakEvenHeadroomPercent: (row.tdpWatts / cell.p90Watts - 1) * 100,
        tpPerGpu: cell.tpPerGpu,
        tpPerMwAtRating:
          cell.tpPerGpu === null ? null : tokPerSecPerMw(cell.tpPerGpu, row.tdpWatts),
        tpPerMw:
          cell.tpPerGpu === null
            ? null
            : tokPerSecPerMw(cell.tpPerGpu, cell.p90Watts * (1 + headroomPercent / 100)),
      },
    ];
  });
  return rows.toSorted(
    (a, b) =>
      Number(a.runIndex !== undefined) - Number(b.runIndex !== undefined) ||
      (a.runIndex ?? 0) - (b.runIndex ?? 0) ||
      b.gainPercent - a.gainPercent,
  );
}

/**
 * Rows in the order the panel shows them: by gain for GPUs per GW (as built), by sized
 * tok/s per MW, largest first, for throughput. Overlay rows stay after the official ones and
 * rows without throughput go last.
 */
export function sortSizingRows<T extends Pick<SizingRow, 'runIndex' | 'tpPerMw'>>(
  rows: readonly T[],
  metric: SizingMetric,
): T[] {
  if (metric === 'gpus') return [...rows];
  return rows.toSorted(
    (a, b) =>
      Number(a.runIndex !== undefined) - Number(b.runIndex !== undefined) ||
      (a.runIndex ?? 0) - (b.runIndex ?? 0) ||
      (b.tpPerMw ?? -1) - (a.tpPerMw ?? -1),
  );
}

/** `i_szmetric` → `tput` for token throughput per MW; anything else reads as GPUs per GW. */
export function parseSizingMetric(value: string | undefined): SizingMetric {
  return value === 'tput' ? 'tput' : 'gpus';
}

/** The Read at presets on the panel; `i_szat` may carry any positive value. */
export const SIZING_INTERACTIVITY_PRESETS = [25, 50, 100, 150, 300] as const;
/** The headroom slider span, in percent. */
export const SIZING_HEADROOM_MAX = 60;

/** `i_szat` → tok/s/user; missing, malformed or non-positive values read as the default. */
export function parseSizingAt(value: string | undefined): number {
  const parsed = Number(value);
  return value && Number.isFinite(parsed) && parsed > 0 ? parsed : SIZING_DEFAULT_INTERACTIVITY;
}

/** `i_szhr` → whole percent inside the slider span; anything else reads as the default. */
export function parseSizingHeadroom(value: string | undefined): number {
  const parsed = Number(value);
  if (!value || !Number.isFinite(parsed)) return SIZING_DEFAULT_HEADROOM;
  return Math.min(SIZING_HEADROOM_MAX, Math.max(0, Math.round(parsed)));
}

/** GPU counts as the chart prints them: 714,286 → `714K`, 1,019,108 → `1,019K`. */
export const formatGpuCount = (gpus: number) =>
  `${Math.round(gpus / 1000).toLocaleString('en-US')}K`;

/** tok/s per MW as the chart prints it, three significant figures: `10.8M`, `7.40M`, `954K`. */
export function formatTokPerMw(value: number): string {
  // Each unit starts at 999.5 of the one below, which three figures round up to 1,000.
  if (value >= 999_500_000) return `${(value / 1e9).toPrecision(3)}B`;
  if (value >= 999_500) return `${(value / 1e6).toPrecision(3)}M`;
  if (value >= 999.5) return `${(value / 1e3).toPrecision(3)}K`;
  return value === 0 ? '0' : value.toPrecision(3);
}

/** Axis ticks are round numbers, so they drop the trailing zeros: `10M`, `2.5M`. */
export function formatTokPerMwTick(value: number): string {
  const text = formatTokPerMw(value);
  const suffix = /[KMB]$/.test(text) ? text.slice(-1) : '';
  return `${Number(text.slice(0, text.length - suffix.length))}${suffix}`;
}

/** A signed whole percent with a true minus sign: `+36%`, `0%`, `−5%`. */
export function formatGain(percent: number): string {
  const rounded = Math.round(percent);
  if (rounded === 0) return '0%';
  return rounded > 0 ? `+${rounded}%` : `\u2212${-rounded}%`;
}

/** GPUs per GW from 0 to `maxHeadroom` percent in `steps` even steps. */
export function sizingCurve(
  p90Watts: number,
  maxHeadroom: number = SIZING_HEADROOM_MAX,
  steps = 60,
): { headroomPercent: number; gpusPerGw: number }[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const headroomPercent = (maxHeadroom * i) / steps;
    return { headroomPercent, gpusPerGw: sizedGpusPerGw(p90Watts, headroomPercent) };
  });
}

/**
 * The row the curve follows: the `i_szgpu` pick when it is on the panel, else GB300 NVL72
 * (the rack the sizing question is usually asked about), else the largest gain.
 */
export function defaultSizingRow<T extends Pick<SizingRow, 'key' | 'hwKey' | 'runIndex'>>(
  rows: readonly T[],
  picked: string | undefined,
): T | undefined {
  return (
    rows.find((row) => row.key === picked) ??
    rows.find((row) => row.runIndex === undefined && row.hwKey.startsWith('gb300')) ??
    rows[0]
  );
}

export interface SizingOmittedLine {
  label: string;
  /** The line's measured range, in tok/s/user. */
  interactivityMin: number;
  interactivityMax: number;
}

/** The lines on the chart that were not measured at `interactivity`, with their measured range. */
export function sizingOmittedLines(
  points: readonly InferenceData[],
  interactivity: number,
  overlay?: Parameters<typeof buildHeadroomRows>[1],
): SizingOmittedLine[] {
  return buildHeadroomRows(points, overlay, [interactivity])
    .filter((row) => !row.cells[0])
    .map(({ label, interactivityMin, interactivityMax }) => ({
      label,
      interactivityMin,
      interactivityMax,
    }));
}

/**
 * The Read at the panel draws: the picked value when some line covers it, else the covered
 * preset nearest to it on a log scale, so a share link or a sparse model never opens on an
 * empty panel. The pick itself is kept and returns once a line covers it again.
 */
export function resolveSizingAt(
  picked: number,
  covers: (interactivity: number) => boolean,
  presets: readonly number[] = SIZING_INTERACTIVITY_PRESETS,
): { interactivity: number; fellBack: boolean } {
  if (covers(picked)) return { interactivity: picked, fellBack: false };
  const nearest = presets
    .filter(covers)
    .toSorted((a, b) => Math.abs(Math.log(a / picked)) - Math.abs(Math.log(b / picked)))[0];
  return nearest === undefined
    ? { interactivity: picked, fellBack: false }
    : { interactivity: nearest, fellBack: true };
}
