/**
 * Pure helpers behind the "One Screen, One Question" redesign: they turn the points a chart
 * already plots into a ranked list of series and the numbers of its stated result.
 */
export interface QuestionPoint {
  hwKey: string;
  x: number;
  hidden?: boolean;
  date?: string;
}

export interface SeriesSummary {
  hwKey: string;
  /** The series' best value of the metric. */
  best: number;
  /** X position of the best point. */
  bestX: number;
  /** Date of the best point's run. */
  date: string | null;
  /** The plotted points in x order, for a sparkline. */
  points: { x: number; y: number }[];
}

export type MetricDirection = 'higher' | 'lower';

/** Reads `tpPerGpu.y` style paths the chart definitions use. */
export function nestedMetric(point: object, path: string): number | null {
  const [key, nestedKey] = path.split('.');
  const value = (point as Record<string, unknown>)[key];
  const leaf =
    nestedKey && typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)[nestedKey]
      : value;
  return typeof leaf === 'number' && Number.isFinite(leaf) ? leaf : null;
}

export function metricDirection(
  metric: string,
  chartDefinition: Record<string, unknown>,
): MetricDirection {
  const roofline = chartDefinition[`${metric}_roofline`];
  return typeof roofline === 'string' && roofline.startsWith('lower_') ? 'lower' : 'higher';
}

/** One summary per series, best first. Points without a positive value are skipped. */
export function summarizeSeries<T extends QuestionPoint>(
  data: readonly T[],
  path: string,
  direction: MetricDirection,
): SeriesSummary[] {
  const bySeries = new Map<string, SeriesSummary>();
  for (const point of data) {
    if (point.hidden) continue;
    const y = nestedMetric(point, path);
    if (y === null || y <= 0 || !Number.isFinite(point.x)) continue;
    let series = bySeries.get(point.hwKey);
    if (!series) {
      series = {
        hwKey: point.hwKey,
        best: y,
        bestX: point.x,
        date: point.date ?? null,
        points: [],
      };
      bySeries.set(point.hwKey, series);
    }
    series.points.push({ x: point.x, y });
    if (direction === 'higher' ? y > series.best : y < series.best) {
      series.best = y;
      series.bestX = point.x;
      series.date = point.date ?? series.date;
    }
  }
  const summaries = [...bySeries.values()];
  for (const series of summaries) series.points.sort((a, b) => a.x - b.x);
  return summaries.sort(
    (a, b) =>
      (direction === 'higher' ? b.best - a.best : a.best - b.best) ||
      a.hwKey.localeCompare(b.hwKey),
  );
}

/** The chip a series belongs to: `b200_sglang` and `b200-trt_vllm` are both `b200`. */
export function seriesChip(hwKey: string): string {
  const cut = hwKey.search(/[-_]/u);
  return cut === -1 ? hwKey : hwKey.slice(0, cut);
}

/**
 * The curated default: each chip's best series, best first, capped at `limit`. The first is the
 * featured series the chart draws in colour.
 */
export function curateSeries(ranked: readonly SeriesSummary[], limit = 5): SeriesSummary[] {
  const seen = new Set<string>();
  const picked: SeriesSummary[] = [];
  for (const series of ranked) {
    const chip = seriesChip(series.hwKey);
    if (seen.has(chip)) continue;
    seen.add(chip);
    picked.push(series);
    if (picked.length === limit) break;
  }
  return picked;
}

/** How many times better the leader is than the runner-up, or null when they tie or one is missing. */
export function leadRatio(
  leader: SeriesSummary | undefined,
  runnerUp: SeriesSummary | undefined,
  direction: MetricDirection,
): number | null {
  if (!leader || !runnerUp) return null;
  const ratio = direction === 'higher' ? leader.best / runnerUp.best : runnerUp.best / leader.best;
  return Number.isFinite(ratio) && ratio >= 1.005 ? ratio : null;
}

/** Compact number for a headline: 4.21M, 12.3K, 2,340, 41.5, 0.412. */
export function formatQuestionNumber(value: number, locale: 'en' | 'zh' = 'en'): string {
  const abs = Math.abs(value);
  const tag = locale === 'zh' ? 'zh-CN' : 'en-US';
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e5) return `${(value / 1e3).toFixed(0)}K`;
  if (abs >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
  if (abs >= 100) return Math.round(value).toLocaleString(tag);
  if (abs >= 10) return value.toFixed(1);
  if (abs >= 1) return value.toFixed(2);
  return value.toPrecision(3);
}

/** The "2.4x" style figure a news headline already states, pulled out as a chip. */
export function headlineDelta(title: string): string | null {
  const times =
    /(?<![\w.])(?<low>\d+(?:\.\d+)?)\s?(?:x|×|倍)(?![A-Za-z\d])(?:\s?(?:to|-|–)\s?(?<high>\d+(?:\.\d+)?)\s?(?:x|×|倍)(?![A-Za-z\d]))?/iu.exec(
      title,
    )?.groups;
  if (times) return times.high ? `${times.low}-${times.high}x` : `${times.low}x`;
  const percent = /(?<![\w.])(?<value>\d+(?:\.\d+)?)\s?%/u.exec(title)?.groups;
  return percent ? `${percent.value}%` : null;
}
