import type {
  MetricSourceSeries,
  QueueDepthPoint,
  TimeSeriesPoint,
  TraceServerMetrics,
} from '@/hooks/api/use-trace-server-metrics';
import type { Locale } from '@/lib/i18n/i18n';

import type { ServerSeriesLike } from './phase-slice';
import { combinedChartCache } from './point-cache-rates';
import { rollingAverage, rollingRatioFromComponents, rollingRatioOfSums } from './time-series-math';

const SMOOTHING_SAMPLES = 50;

export function engineSeriesName(engineLabel: string, index: number, locale: Locale): string {
  if (/^(?:[PD][1-9]\d*|prefill|decode|router|combined)$/u.test(engineLabel)) return engineLabel;
  const fallback = locale === 'zh' ? `引擎 ${index + 1}` : `Engine ${index + 1}`;
  // Legacy duplicate ranks can include a worker ID or host:port in parentheses.
  const [rank] = engineLabel.split(' (', 1);
  if (!rank || !/^(?:(?:DP|prefill|decode|router|combined) )?\d+(?: #\d+)?$/u.test(rank)) {
    return fallback;
  }
  const label = /^\d/u.test(rank) ? `DP ${rank}` : rank;
  return rank === engineLabel ? label : `${label} (${fallback})`;
}

const validRate = ({ value }: TimeSeriesPoint) =>
  Number.isFinite(value) && value >= 0 && value <= 1;

/** The series one metrics source reports, under the names the charts read. */
export function metricSourceSeries(source: MetricSourceSeries): ServerSeriesLike {
  return {
    kvCacheUsage: source.kvCacheUsage,
    prefixCacheHitRate: source.prefixCacheHitRate,
    queueDepth: source.queueDepth,
    promptTokensBySource: source.promptTokensBySource,
    prefillTps: source.promptTps,
    decodeTps: source.generationTps,
    prefixCacheHitsTps: source.prefixCacheHitsTps,
    hostKvCacheUsage: source.hostKvCacheUsage,
    kvCacheUsageByEngine: source.kvCacheUsageByEngine,
  };
}

/** Whether the chip and CPU tiers share one hit counter in the shown series. */
export function hasCombinedCache(
  metrics: TraceServerMetrics,
  family: string | undefined,
  sources: ServerSeriesLike['promptTokensBySource'] | undefined,
): boolean {
  return (
    combinedChartCache(metrics.meta, sources) ||
    (family === 'trt' && Boolean(sources?.['cache hit']?.length))
  );
}

function utilizationLine(points: TimeSeriesPoint[]) {
  const raw = points.filter(validRate);
  return { raw, average: rollingAverage(raw, SMOOTHING_SAMPLES) };
}

export function kvCacheLines(series: ServerSeriesLike, locale: Locale) {
  const engines = series.kvCacheUsageByEngine ?? [];
  return {
    chip: utilizationLine(series.kvCacheUsage),
    host: utilizationLine(series.hostKvCacheUsage),
    engines:
      engines.length > 1
        ? engines
            .map((engine, index) => ({
              name: engineSeriesName(engine.engineLabel, index, locale),
              index,
              average: utilizationLine(engine.points).average,
            }))
            .filter(({ average }) => average.length > 0)
        : [],
    hasPerEngine: engines.length > 1,
  };
}

export function queueDepthLine(
  queueDepth: QueueDepthPoint[],
  key: Exclude<keyof QueueDepthPoint, 't'>,
): TimeSeriesPoint[] {
  return rollingAverage(
    queueDepth
      .filter((p) => Number.isFinite(p[key]) && p[key] >= 0)
      .map((p) => ({ t: p.t, value: p[key] })),
    SMOOTHING_SAMPLES,
  );
}

export function intervalHitRates(
  series: Pick<ServerSeriesLike, 'prefixCacheHitRate' | 'prefixCacheHitsTps' | 'prefillTps'>,
  promptDenominator: boolean,
) {
  const rates = series.prefixCacheHitRate.filter(validRate);
  const covered = new Set(rates.map((p) => p.t));
  const hits = series.prefixCacheHitsTps.filter(
    (p) => covered.has(p.t) && Number.isFinite(p.value) && p.value >= 0,
  );
  if (promptDenominator) {
    // Service and role projections use the same prompt denominator. Do not
    // interpret missing hits as zero or let a bad tick pollute adjacent windows.
    const byTime = new Map(hits.map((p) => [p.t, p.value]));
    const prompts = series.prefillTps.filter(
      ({ t, value }) => Number.isFinite(value) && value > 0 && (byTime.get(t) ?? Infinity) <= value,
    );
    return rollingRatioOfSums(hits, prompts, 50, Infinity).filter(validRate);
  }
  if (hits.length === 0) return rollingAverage(rates, 50);
  return rollingRatioFromComponents(rates, hits, series.prefillTps, 50, Infinity).filter(validRate);
}
