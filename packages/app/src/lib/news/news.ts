import { type ModelName, type ScenarioKey, SITE_URL } from '@semianalysisai/inferencex-constants';

import { makeRunComparisonEntry } from '@/components/inference/utils/comparisonEntry';
import { type Locale, localePath } from '@/lib/i18n/i18n';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { NEWS_2025_Q4 } from './entries/2025-q4';
import { NEWS_2026_Q1 } from './entries/2026-q1';
import { NEWS_2026_Q2 } from './entries/2026-q2';
import { NEWS_2026_Q3 } from './entries/2026-q3';
import { NEWS_2026_Q4 } from './entries/2026-q4';
import { NEWS_SUBMISSIONS } from './entries/submissions';
import { NEWS_SUPPORTERS } from './entries/supporters';

export interface NewsCopy {
  title: string;
  summary: string;
}

/** A view of the inference dashboard. */
export interface NewsDashboardView {
  model: ModelName;
  /** Defaults to the agentic scenario. */
  sequence?: ScenarioKey;
  /** One precision key, or several joined with commas. */
  precision: string;
  /** Engine graph (`g_engine`) for a model whose engines never share a graph. */
  engine?: string;
  /** Y-axis metric (`i_metric`) when the default cost metric cannot plot every system. */
  metric?: string;
  /** Save the latency axis for results compared at an end-to-end latency target. */
  xmode?: 'interactivity' | 'e2e';
  /** Spec decoding filter (`i_spec`): `stp` when the system ran without it, so chips compare like for like. */
  spec?: 'stp';
}

/** Two snapshots of the same systems, drawn as before and after curves. */
export interface NewsComparison extends NewsDashboardView {
  /** Dashboard hardware keys (`<hardware>_<framework>`). */
  gpus: readonly string[];
  before: string;
  after: string;
  /** Pin exact runs when a later snapshot also carries forward the previous stack. */
  runs?: { before: string; after: string };
  /** Systems whose `after` curve glows; defaults to every one in `gpus`. */
  focus?: readonly string[];
  /**
   * Perf rulers drawn between the before and after curves of the first system in `gpus`:
   * vertical rulers at each `at` x value, plus one horizontal ruler between the two curves'
   * best x ends (max interactivity, or min latency on the latency axis) when `edge` is set.
   */
  rulers?: { at: readonly number[]; edge?: true };
}

/**
 * The dashboard as it stood on one run date: the entry's system next to the best setup of every
 * chip with comparable results then.
 */
export interface NewsSnapshot extends NewsDashboardView {
  date: string;
  /** Dashboard hardware key (`<hardware>_<framework>`) of the system the entry is about. */
  system: string;
  /**
   * Every other chip's best setup that day, set only when another setup on `system`'s chip would
   * otherwise hide it. That other setup is left out, so no two engines share a chip.
   */
  pinned?: readonly string[];
  /** Draw every listed setup, including several on one chip, instead of each chip's best (`i_best=0`). */
  everySetup?: true;
  /** Systems whose curves are drawn in neon (`i_neon_keys`). */
  neon?: readonly string[];
  /**
   * Perf rulers between two systems' curves: a vertical ruler at each `x`, and a horizontal ruler
   * between the curves' best x ends for each `edge` pair. Each pair is `[upper, lower]`.
   */
  rulers?: {
    at?: readonly { x: number; pair: readonly [string, string] }[];
    edge?: readonly (readonly [string, string])[];
  };
}

export const NEWS_TAGS = {
  preview: { en: 'New preview', zh: '新预览' },
  optimization: { en: 'Optimization', zh: '性能优化' },
  'new-model': { en: 'New model', zh: '新模型' },
  'new-accelerator': { en: 'New accelerator', zh: '新加速器' },
  results: { en: 'Results', zh: '结果' },
  feature: { en: 'Feature', zh: '新功能' },
  article: { en: 'Article', zh: '文章' },
  supporter: { en: 'Supporter', zh: '支持者' },
} as const;

export type NewsTag = keyof typeof NEWS_TAGS;

export interface NewsEntry {
  /**
   * Stable anchor, feed guid and notification key: `YYYY-MM-DD-<slug>` with the date the entry first
   * shipped. Never rename one after it ships, even when `date` or the copy is corrected.
   */
  id: string;
  date: string;
  /**
   * UTC time the entry went public, as `YYYY-MM-DDTHH:MM:SSZ`, on `date` in UTC or US Eastern time.
   * Use the production ingest time of the run the entry shows, else the post or merge time.
   * `<date>T00:00:00Z` marks an unknown time. Entries that share a `date` sort newest first.
   */
  publishedAt: string;
  tag: NewsTag;
  /**
   * Public path of the logo shown next to the entry. An entry about one accelerator vendor shows
   * that vendor's logo instead, except for model announcements.
   */
  logo: string;
  /**
   * Dashboard hardware key of the chip a new model first ran on, when all its first results ran on
   * one vendor's chips. This metadata does not affect the displayed logo.
   */
  accelerator?: string;
  /** Site path (`/infx/...`) or absolute URL the entry points to. */
  href?: string;
  /** The entry links to before and after curves instead of `href`. Every optimization sets it. */
  compare?: NewsComparison;
  /** The entry links to the dashboard as it stood on its date instead of `href`. */
  snapshot?: NewsSnapshot;
  en: NewsCopy;
  zh: NewsCopy;
}

const NEWS_ENTRIES: readonly NewsEntry[] = [
  ...NEWS_2025_Q4,
  ...NEWS_2026_Q1,
  ...NEWS_2026_Q2,
  ...NEWS_2026_Q3,
  ...NEWS_2026_Q4,
  ...NEWS_SUBMISSIONS,
  ...NEWS_SUPPORTERS,
];

export function getAllNews(entries: readonly NewsEntry[] = NEWS_ENTRIES): NewsEntry[] {
  return entries.toSorted(compareNewsNewestFirst);
}

/** Newest date first, then newest `publishedAt`, then id. */
export function compareNewsNewestFirst(a: NewsEntry, b: NewsEntry): number {
  return (
    b.date.localeCompare(a.date) ||
    b.publishedAt.localeCompare(a.publishedAt) ||
    a.id.localeCompare(b.id)
  );
}

export function newsAnchorUrl(id: string, locale: Locale = 'en'): string {
  return `${SITE_URL}${localePath('/news', locale)}#${id}`;
}

function dashboardHref(
  view: NewsDashboardView,
  runDate: string,
  {
    gpus,
    dates,
    focus,
    focusDate,
    everySetup,
    rulers,
    hrulers,
    neon,
  }: {
    gpus?: readonly string[];
    dates?: string;
    focus?: string;
    focusDate?: string;
    everySetup?: boolean;
    rulers?: string;
    hrulers?: string;
    neon?: readonly string[];
  } = {},
): string {
  const query = new URLSearchParams({
    g_model: view.model,
    g_rundate: runDate,
    i_seq: view.sequence ?? 'agentic-traces',
    i_prec: view.precision,
    i_xmode: view.xmode ?? 'interactivity',
  });
  if (gpus) query.set('i_gpus', gpus.join(','));
  if (dates) query.set('i_dates', dates);
  if (view.engine) query.set('g_engine', view.engine);
  if (view.metric) query.set('i_metric', view.metric);
  if (view.spec) query.set('i_spec', view.spec);
  if (focus) query.set('i_focus', focus);
  if (focusDate) query.set('i_focus_date', focusDate);
  if (everySetup) query.set('i_best', '0');
  if (rulers) query.set('i_rulers', rulers);
  if (hrulers) query.set('i_hrulers', hrulers);
  if (neon && neon.length > 0) {
    query.set('i_neon', '1');
    query.set('i_neon_keys', neon.join(','));
  }
  return `${getDashboardRoute('inference').path}?${query}`;
}

export function newsComparisonHref(compare: NewsComparison): string {
  const { before, after, runs } = compare;
  const baseline = runs ? makeRunComparisonEntry(before, runs.before) : before;
  const current = runs ? makeRunComparisonEntry(after, runs.after) : after;
  return dashboardHref(compare, compare.after, {
    gpus: compare.gpus,
    dates: `${baseline},${current}`,
    focus: (compare.focus ?? compare.gpus).join(','),
    focusDate: current,
    ...comparisonRulers(compare, baseline, current),
  });
}

function comparisonRulers(
  compare: NewsComparison,
  baseline: string,
  current: string,
): { rulers?: string; hrulers?: string } {
  if (!compare.rulers || compare.gpus.length === 0) return {};
  const precision = compare.precision.split(',')[0];
  const curve = (date: string) => `roofline-${date}_${compare.gpus[0]}_${precision}`;
  const pair = `${curve(current)}|${curve(baseline)}`;
  return {
    rulers: compare.rulers.at.map((x) => `${x}|${pair}`).join(';') || undefined,
    hrulers: compare.rulers.edge ? pair : undefined,
  };
}

export function newsSnapshotHref(snapshot: NewsSnapshot): string {
  return dashboardHref(snapshot, snapshot.date, {
    gpus: snapshot.pinned && [snapshot.system, ...snapshot.pinned],
    focus: snapshot.system,
    everySetup: snapshot.everySetup,
    neon: snapshot.neon,
    ...snapshotRulers(snapshot),
  });
}

function snapshotRulers(snapshot: NewsSnapshot): { rulers?: string; hrulers?: string } {
  if (!snapshot.rulers) return {};
  const precision = snapshot.precision.split(',')[0];
  const pair = ([upper, lower]: readonly [string, string]) =>
    `roofline-${upper}_${precision}|roofline-${lower}_${precision}`;
  return {
    rulers: snapshot.rulers.at?.map(({ x, pair: p }) => `${x}|${pair(p)}`).join(';') || undefined,
    hrulers: snapshot.rulers.edge?.map(pair).join(';') || undefined,
  };
}

/** Site path or absolute URL the entry opens, if any. */
export function newsEntryHref(entry: NewsEntry): string | undefined {
  if (entry.compare) return newsComparisonHref(entry.compare);
  if (entry.snapshot) return newsSnapshotHref(entry.snapshot);
  return entry.href;
}

/** Original destination for API clients and direct Slack webhooks, falling back to the archive anchor. */
export function newsEntryUrl(entry: NewsEntry): string {
  const href = newsEntryHref(entry);
  if (!href) return newsAnchorUrl(entry.id);
  return href.startsWith('/') ? `${SITE_URL}${href}` : href;
}

/** Size of the RSS thumbnail at `/news/<id>/thumbnail.png`. */
export const NEWS_THUMBNAIL_SIZE = { width: 1200, height: 630 } as const;

export function newsThumbnailUrl(id: string): string {
  return `${SITE_URL}/news/${id}/thumbnail.png`;
}
