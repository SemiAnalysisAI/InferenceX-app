import type { InferenceData } from '@/components/inference/types';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel, type Model } from '@/lib/catalog/data-mappings';
import type { Locale } from '@/lib/i18n/i18n';
import type { NewsEntry } from '@/lib/news/news';

export interface CuratedSeriesSelection {
  keys: string[];
  featuredKey: string | null;
  totalAvailable: number;
}

export interface StatedResult {
  headline: string;
  featuredLabel: string;
  featuredHwKey: string;
  peakValueFormatted: string;
  interactivityFormatted: string;
  runnerUpLabel: string | null;
  ratioFormatted: string | null;
  metricUnit: string;
}

export interface WeeklyNewsEdition {
  weekId: string;
  startDate: string;
  endDate: string;
  label: string;
  entries: NewsEntry[];
}

function seriesPeakY(points: InferenceData[]): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const pt of points) {
    if (Number.isFinite(pt.y) && pt.y > best) best = pt.y;
  }
  return best;
}

function isLowerBetterMetric(metricKey: string): boolean {
  return (
    metricKey.startsWith('y_cost') ||
    metricKey.includes('energy') ||
    metricKey.includes('joules') ||
    metricKey.includes('power')
  );
}

/**
 * Selects up to `maxSeries` distinct hardware series from the live plotted points,
 * ordered by best performance on the active Y-axis metric.
 */
export function selectCuratedSeries(
  points: readonly InferenceData[],
  metricKey: string,
  maxSeries = 5,
): CuratedSeriesSelection {
  const byHw = new Map<string, InferenceData[]>();
  for (const pt of points) {
    if (!Number.isFinite(pt.y) || !Number.isFinite(pt.x)) continue;
    const key = String(pt.hwKey);
    const list = byHw.get(key);
    if (list) list.push(pt);
    else byHw.set(key, [pt]);
  }

  const lowerBetter = isLowerBetterMetric(metricKey);
  const ranked = [...byHw.entries()]
    .map(([hwKey, pts]) => {
      const score = lowerBetter ? Math.min(...pts.map((p) => p.y)) : seriesPeakY(pts);
      return { hwKey, score, count: pts.length };
    })
    .toSorted((a, b) => (lowerBetter ? a.score - b.score : b.score - a.score));

  // Deduplicate by display GPU label when possible so the top 5 span distinct accelerators first,
  // then backfill with remaining ranked entries up to maxSeries.
  const picked: string[] = [];
  const seenLabels = new Set<string>();
  for (const entry of ranked) {
    if (picked.length >= maxSeries) break;
    const cfg = getHardwareConfig(entry.hwKey as never);
    const chipLabel = (cfg.label || entry.hwKey.split(/[-_]/)[0] || entry.hwKey).toLowerCase();
    if (!seenLabels.has(chipLabel)) {
      seenLabels.add(chipLabel);
      picked.push(entry.hwKey);
    }
  }
  for (const entry of ranked) {
    if (picked.length >= maxSeries) break;
    if (!picked.includes(entry.hwKey)) picked.push(entry.hwKey);
  }

  return {
    keys: picked,
    featuredKey: picked[0] ?? null,
    totalAvailable: ranked.length,
  };
}

export function formatMetricCompact(value: number, metricKey: string, locale: Locale): string {
  const numLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
  if (!Number.isFinite(value)) return '—';
  if (metricKey.startsWith('y_tokensPerDollar')) {
    if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
    return value.toFixed(0);
  }
  if (metricKey.startsWith('y_cost')) {
    return `$${value.toFixed(2)}`;
  }
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString(numLocale);
}

export function metricShortUnit(metricKey: string, locale: Locale): string {
  if (metricKey.startsWith('y_tokensPerDollar')) {
    return locale === 'zh' ? 'tok / $1 TCO' : 'tok / $1 TCO';
  }
  if (metricKey === 'y_tpPerMw') {
    return locale === 'zh' ? 'tok/s/MW' : 'tok/s/MW';
  }
  if (metricKey.startsWith('y_cost')) {
    return locale === 'zh' ? '$/1M tok' : '$/1M tok';
  }
  return locale === 'zh' ? 'tok/s/芯片' : 'tok/s/chip';
}

/**
 * Computes a truthful, real-data one-line stated result directly from the live plotted points.
 */
export function computeStatedResult(
  points: readonly InferenceData[],
  metricKey: string,
  model: Model,
  locale: Locale,
  featuredOverride?: string | null,
): StatedResult | null {
  const valid = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && p.y > 0);
  if (valid.length === 0) return null;

  const lowerBetter = isLowerBetterMetric(metricKey);
  const byHw = new Map<string, InferenceData[]>();
  for (const pt of valid) {
    const key = String(pt.hwKey);
    const list = byHw.get(key);
    if (list) list.push(pt);
    else byHw.set(key, [pt]);
  }

  const pickBestPoint = (pts: InferenceData[]) =>
    pts.reduce((best, cur) =>
      lowerBetter ? (cur.y < best.y ? cur : best) : cur.y > best.y ? cur : best,
    );

  const ranked = [...byHw.entries()]
    .map(([hwKey, pts]) => ({ hwKey, bestPoint: pickBestPoint(pts) }))
    .toSorted((a, b) =>
      lowerBetter ? a.bestPoint.y - b.bestPoint.y : b.bestPoint.y - a.bestPoint.y,
    );

  if (ranked.length === 0) return null;

  const featuredEntry =
    (featuredOverride ? ranked.find((r) => r.hwKey === featuredOverride) : undefined) ?? ranked[0];
  const peerEntry = ranked.find((r) => r.hwKey !== featuredEntry.hwKey) ?? null;

  const featuredLabel = getHardwareConfig(featuredEntry.hwKey, model).label;
  const runnerUpLabel = peerEntry ? getHardwareConfig(peerEntry.hwKey, model).label : null;
  const modelLabel = getModelLabel(model);
  const peakValueFormatted = formatMetricCompact(featuredEntry.bestPoint.y, metricKey, locale);
  const metricUnit = metricShortUnit(metricKey, locale);
  const interactivityFormatted = `${Math.round(featuredEntry.bestPoint.x)} tok/s/user`;

  let ratioFormatted: string | null = null;
  if (peerEntry && peerEntry.bestPoint.y > 0 && featuredEntry.bestPoint.y > 0) {
    const rawRatio = lowerBetter
      ? peerEntry.bestPoint.y / featuredEntry.bestPoint.y
      : featuredEntry.bestPoint.y / peerEntry.bestPoint.y;
    if (Number.isFinite(rawRatio) && rawRatio >= 1.03 && rawRatio < 100) {
      ratioFormatted = `${rawRatio.toFixed(2)}x`;
    }
  }

  const headline =
    locale === 'zh'
      ? ratioFormatted && runnerUpLabel
        ? `${featuredLabel} 在 ${modelLabel} 上达到 ${peakValueFormatted} ${metricUnit}（${interactivityFormatted}），领先次优 ${runnerUpLabel} ${ratioFormatted}。`
        : `${featuredLabel} 在 ${modelLabel} 上达到 ${peakValueFormatted} ${metricUnit}（${interactivityFormatted}）。`
      : ratioFormatted && runnerUpLabel
        ? `${featuredLabel} leads ${modelLabel} at ${peakValueFormatted} ${metricUnit} (${interactivityFormatted}), ${ratioFormatted} ahead of ${runnerUpLabel}.`
        : `${featuredLabel} reaches ${peakValueFormatted} ${metricUnit} at ${interactivityFormatted} on ${modelLabel}.`;

  return {
    headline,
    featuredLabel,
    featuredHwKey: featuredEntry.hwKey,
    peakValueFormatted,
    interactivityFormatted,
    runnerUpLabel,
    ratioFormatted,
    metricUnit,
  };
}

/**
 * Extracts a real quantified delta chip solely from the real entry title.
 * Uses negative lookbehind so accelerator names like MI355X or TPU7x are never mistaken for multipliers.
 */
export function extractNewsDelta(entry: NewsEntry, locale: Locale): string | null {
  const title = entry[locale].title;
  const pct = title.match(/(?<![A-Za-z0-9])[+-]?\d+(?:\.\d+)?%/);
  if (pct) return pct[0];
  const rangeEn = title.match(
    /(?<![A-Za-z0-9])(?<lo>\d+(?:\.\d+)?)x\s*(?:to|–|-)\s*(?<hi>\d+(?:\.\d+)?)x\b/i,
  );
  if (rangeEn?.groups) return `${rangeEn.groups.lo}x–${rangeEn.groups.hi}x`;
  const rangeZh = title.match(
    /(?<![A-Za-z0-9])(?<lo>\d+(?:\.\d+)?)\s*(?:至|到|-|–)\s*(?<hi>\d+(?:\.\d+)?)\s*倍/,
  );
  if (rangeZh?.groups) return `${rangeZh.groups.lo}x–${rangeZh.groups.hi}x`;
  const multEn = title.match(/(?<![A-Za-z0-9])(?<val>\d+(?:\.\d+)?)x\b/i);
  if (multEn?.groups) return `${multEn.groups.val}x`;
  const multZh = title.match(/(?<![A-Za-z0-9])(?<val>\d+(?:\.\d+)?)\s*倍/);
  if (multZh?.groups) return `${multZh.groups.val}x`;
  const rate = title.match(/(?<![A-Za-z0-9])(?<val>\d[\d,]*(?:\.\d+)?)\s*tok\/s(?:\/user)?/i);
  if (rate?.groups) return `${rate.groups.val} tok/s`;
  return null;
}

function toUtcDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

function formatUtcIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function formatIsoDate(iso: string, locale: Locale): string {
  const date = toUtcDate(iso);
  if (locale === 'zh') {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatEditionRange(start: Date, end: Date, locale: Locale): string {
  if (locale === 'zh') {
    const startFmt = new Intl.DateTimeFormat('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(start);
    const endFmt = new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(end);
    return `${startFmt} – ${endFmt} 周刊`;
  }
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const startFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(start);
  const endFmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(end);
  return `Week of ${startFmt} – ${endFmt}`;
}

/**
 * Groups real news entries into Monday-to-Sunday named weekly editions.
 */
export function groupNewsByWeek(
  entries: readonly NewsEntry[],
  locale: Locale,
): WeeklyNewsEdition[] {
  const map = new Map<string, WeeklyNewsEdition>();
  for (const entry of entries) {
    const d = toUtcDate(entry.date);
    const day = d.getUTCDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() + diffToMonday);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    const weekId = formatUtcIso(monday);
    const existing = map.get(weekId);
    if (existing) {
      existing.entries.push(entry);
    } else {
      map.set(weekId, {
        weekId,
        startDate: weekId,
        endDate: formatUtcIso(sunday),
        label: formatEditionRange(monday, sunday, locale),
        entries: [entry],
      });
    }
  }
  return [...map.values()].toSorted((a, b) => b.weekId.localeCompare(a.weekId));
}

function escapeCsvField(val: string | number | undefined): string {
  const str = val === undefined ? '' : String(val);
  return /[",\n]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
}

export function buildChartCsv(
  points: readonly InferenceData[],
  metricKey: string,
  modelLabel: string,
): string {
  const header = [
    'model',
    'hwKey',
    'precision',
    'conc',
    'x_interactivity',
    metricKey,
    'date',
    'run_url',
  ];
  const rows = points.map((pt) =>
    [
      escapeCsvField(modelLabel),
      escapeCsvField(String(pt.hwKey)),
      escapeCsvField(pt.precision),
      escapeCsvField(pt.conc),
      escapeCsvField(Number.isFinite(pt.x) ? pt.x.toFixed(3) : ''),
      escapeCsvField(Number.isFinite(pt.y) ? pt.y.toFixed(4) : ''),
      escapeCsvField(pt.date),
      escapeCsvField(pt.run_url ?? ''),
    ].join(','),
  );
  return [header.join(','), ...rows].join('\n');
}

export function buildChartCitation(args: {
  modelLabel: string;
  metricLabel: string;
  date: string;
  url: string;
  runUrl?: string | null;
}): { plain: string; bibtex: string } {
  const year = args.date.slice(0, 4) || '2026';
  const plain = `SemiAnalysis InferenceX (${year}). ${args.modelLabel} — ${args.metricLabel} benchmark data (${args.date}). Available at: ${args.url}${args.runUrl ? ` (CI Run: ${args.runUrl})` : ''}`;
  const slug = args.modelLabel
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '_')
    .replaceAll(/^_|_$/g, '');
  const bibtex = `@misc{inferencex_${slug}_${year},
  author = {{SemiAnalysis InferenceX}},
  title = {${args.modelLabel}: ${args.metricLabel}},
  year = {${year}},
  note = {Benchmark run date: ${args.date}${args.runUrl ? `; CI run: ${args.runUrl}` : ''}},
  howpublished = {\\url{${args.url}}}
}`;
  return { plain, bibtex };
}
