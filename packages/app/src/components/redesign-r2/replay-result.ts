import { METRIC_REGISTRY, type MetricConfigKey } from '@/components/inference/metric-registry';
import type { InferenceData, RenderableGraph } from '@/components/inference/types';
import { compactAxisTickFormat } from '@/lib/charts/chart-rendering';

export interface ReplayMeasurement {
  point: InferenceData;
  hardware: string;
}

export interface ReplayEvidence {
  current: ReplayMeasurement;
  baseline: ReplayMeasurement | null;
  sharedConcurrency: boolean;
  throughputDeltaPct: number | null;
  interactivityDeltaPct: number | null;
}

function measuredPoints(graphs: readonly RenderableGraph[]): InferenceData[] {
  return graphs.flatMap((graph) =>
    graph.data.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
  );
}

function newestDate(points: readonly InferenceData[]): string | null {
  return points.reduce<string | null>((latest, point) => {
    const date = point.curve_date ?? point.date;
    return !latest || date > latest ? date : latest;
  }, null);
}

export function replayPeak(graphs: readonly RenderableGraph[]): ReplayMeasurement | null {
  const latestDate = newestDate(measuredPoints(graphs));
  if (!latestDate) return null;
  const candidates = measuredPoints(graphs).filter(
    (point) => (point.curve_date ?? point.date) === latestDate,
  );
  const point = candidates.reduce<InferenceData | null>(
    (best, candidate) => (!best || candidate.y > best.y ? candidate : best),
    null,
  );
  return point ? { point, hardware: point.hwKey } : null;
}

/**
 * Picks the latest measured point and the same hardware/concurrency from the
 * preceding plotted date. No extrapolation or cross-concurrency ratio is made.
 */
function percentageChange(current: number, previous: number | undefined): number | null {
  return previous && Number.isFinite(previous) ? ((current - previous) / previous) * 100 : null;
}

export function replayEvidence(graphs: readonly RenderableGraph[]): ReplayEvidence | null {
  const peak = replayPeak(graphs);
  if (!peak) return null;
  const currentDate = peak.point.curve_date ?? peak.point.date;
  const baseline = measuredPoints(graphs)
    .filter(
      (point) =>
        (point.curve_date ?? point.date) !== currentDate &&
        point.hwKey === peak.point.hwKey &&
        point.conc === peak.point.conc,
    )
    .sort((a, b) => (b.curve_date ?? b.date).localeCompare(a.curve_date ?? a.date) || b.y - a.y)[0];
  return {
    current: peak,
    baseline: baseline ? { point: baseline, hardware: baseline.hwKey } : null,
    sharedConcurrency: Boolean(baseline),
    throughputDeltaPct: baseline ? percentageChange(peak.point.y, baseline.y) : null,
    interactivityDeltaPct: baseline ? percentageChange(peak.point.x, baseline.x) : null,
  };
}

export function replayCuratedHardware(graphs: readonly RenderableGraph[], limit = 5): string[] {
  const featured = replayPeak(graphs)?.point.hwKey;
  const ranked = new Map<string, { date: string; peak: number }>();
  for (const point of measuredPoints(graphs)) {
    const date = point.curve_date ?? point.date;
    const previous = ranked.get(point.hwKey);
    if (!previous || date > previous.date || (date === previous.date && point.y > previous.peak)) {
      ranked.set(point.hwKey, { date, peak: point.y });
    }
  }
  const others = [...ranked]
    .filter(([key]) => key !== featured)
    .sort(([, a], [, b]) => b.date.localeCompare(a.date) || b.peak - a.peak)
    .map(([key]) => key);
  return (featured ? [featured, ...others] : others).slice(0, Math.max(0, limit));
}

export function replayScopedDashboardHardware(
  graphs: readonly RenderableGraph[],
  activeHardware: ReadonlySet<string>,
  scoped: boolean,
): Set<string> | null {
  if (!scoped) return null;
  const featured = replayCuratedHardware(graphs);
  const selected = new Set(featured);
  if (activeHardware.size > 0) {
    for (const key of selected) if (!activeHardware.has(key)) selected.delete(key);
  }
  return selected;
}

export function replaySeriesCount(graphs: readonly RenderableGraph[]): number {
  return new Set(
    measuredPoints(graphs).map((point) => `${point.hwKey}|${point.curve_date ?? point.date}`),
  ).size;
}

export function replayDataDate(graphs: readonly RenderableGraph[]): string | null {
  return newestDate(measuredPoints(graphs));
}

export function replayRunUrl(graphs: readonly RenderableGraph[]): string | null {
  const peak = replayPeak(graphs);
  return peak?.point.run_url ?? null;
}

export function formatReplayNumber(value: number, locale: 'en' | 'zh'): string {
  const absolute = Math.abs(value);
  const maximumFractionDigits = absolute >= 1000 ? 0 : absolute >= 100 ? 1 : 2;
  return value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    maximumFractionDigits,
  });
}

/** Keep the measured direction: tokens per dollar is the reciprocal of dollars per million. */
export function replayMetricUnit(metric: MetricConfigKey, locale: 'en' | 'zh'): string {
  const key = metric.slice(2) as keyof typeof METRIC_REGISTRY;
  const definition = METRIC_REGISTRY[key];
  if (!definition) return '';
  const label = locale === 'zh' ? definition.labelZh : definition.label;
  if (/tokensPerDollar|TokensPerDollar/.test(metric)) return 'tok/$1 TCO';
  if (metric.includes('costPerMillion')) return '$/1M tok';
  return /[（(](?<unit>[^()（）]*)[)）]$/.exec(label)?.groups?.unit ?? '';
}

export function formatReplayMetric(
  value: number,
  metric: MetricConfigKey,
  locale: 'en' | 'zh',
): string {
  if (/tokensPerDollar|TokensPerDollar/.test(metric)) {
    return compactAxisTickFormat([0, value])(value);
  }
  return formatReplayNumber(value, locale);
}
