import type { InferenceData } from '@/components/inference/types';
import { getHardwareConfig } from '@/lib/catalog/constants';

export interface RankedSeries {
  hwKey: string;
  label: string;
  /** The best value this system reaches on the drawn metric. */
  best: number;
  /** Interactivity (the x value) at that best point. */
  bestX: number;
  precision: string;
  points: number;
}

/** Ranks the systems on a chart by the best value each one reaches. Lower-is-better metrics pass `maximize: false`. */
export function rankSeries(
  data: readonly InferenceData[],
  model?: string,
  maximize = true,
): RankedSeries[] {
  const byKey = new Map<string, RankedSeries>();
  for (const point of data) {
    if (point.hidden || !Number.isFinite(point.y)) continue;
    const key = String(point.hwKey);
    const entry = byKey.get(key);
    if (!entry) {
      const hw = getHardwareConfig(key, model);
      byKey.set(key, {
        hwKey: key,
        label: hw.suffix ? `${hw.label} ${hw.suffix}` : hw.label,
        best: point.y,
        bestX: point.x,
        precision: point.precision,
        points: 1,
      });
      continue;
    }
    entry.points += 1;
    if (maximize ? point.y > entry.best : point.y < entry.best) {
      entry.best = point.y;
      entry.bestX = point.x;
      entry.precision = point.precision;
    }
  }
  return [...byKey.values()].toSorted((a, b) => (maximize ? b.best - a.best : a.best - b.best));
}

/** The newest run date among the drawn points, and that run's URL when the data carries one. */
export function latestRun(data: readonly InferenceData[]): {
  date: string | null;
  runUrl: string | null;
} {
  let date: string | null = null;
  let runUrl: string | null = null;
  for (const point of data) {
    if (point.hidden || !point.date) continue;
    if (date === null || point.date > date) {
      date = point.date;
      runUrl = point.run_url ?? null;
    } else if (point.date === date && !runUrl && point.run_url) {
      runUrl = point.run_url;
    }
  }
  // Comparison views key dates as `YYYY-MM-DD~r<run id>`; show the calendar date only.
  return { date: date ? date.split('~')[0]! : null, runUrl };
}

const compact = (locale: string) =>
  new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 2,
  });

export function formatMetricValue(value: number, locale: string): string {
  if (Math.abs(value) >= 1000) return compact(locale).format(value);
  return value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    maximumFractionDigits: Math.abs(value) >= 10 ? 1 : 3,
  });
}
