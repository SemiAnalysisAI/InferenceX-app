import type { Model } from '@/lib/catalog/data-mappings';
import { toModel } from '@/lib/compare/compare-enum-coerce';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, NEWS_TAGS, type NewsTag } from '@/lib/news/news';

export interface ReplayEntry {
  id: string;
  date: string;
  title: string;
  summary: string;
  tag: string;
  href: string;
  storyHref: string;
  model: Model;
  precision: string;
  systems: readonly string[];
  before: string | null;
  after: string | null;
}

export type ReplayQuestion = 'speed' | 'e2e' | 'cost' | 'power';

export function replayComparisonHref(
  entry: ReplayEntry,
  question: ReplayQuestion,
  locale: Locale,
): string {
  const url = new URL(entry.href, 'https://inferencex.semianalysis.com');
  const active = [...entry.systems].slice(0, 2);
  url.searchParams.set('i_gpus', active.join(','));
  url.searchParams.set('i_active', active.join(','));
  url.searchParams.set('i_focus', active[0] ?? '');
  url.searchParams.set(
    'i_metric',
    question === 'cost' ? 'y_tokensPerDollarH' : question === 'power' ? 'y_tpPerMw' : 'y_tpPerGpu',
  );
  url.searchParams.set('i_xmode', question === 'e2e' ? 'e2e' : 'interactivity');
  url.searchParams.set('i_e2e_xmetric', 'p90_e2el');
  const pathname = url.pathname.replace(/^\/zh(?=\/|$)/, '');
  return `${locale === 'zh' && !pathname.startsWith('/zh') ? '/zh' : ''}${pathname}${url.search}`;
}

export function getReplayEntries(locale: Locale): ReplayEntry[] {
  return getAllNews()
    .filter((entry) => entry.compare ?? entry.snapshot)
    .slice(0, 6)
    .flatMap((entry) => {
      const view = entry.compare ?? entry.snapshot;
      const target = newsEntryHref(entry);
      const model = view ? toModel(view.model) : null;
      if (!view || !target || !model) return [];
      return [
        {
          id: entry.id,
          date: entry.date,
          title: entry[locale].title,
          summary: entry[locale].summary,
          tag: NEWS_TAGS[entry.tag as NewsTag][locale],
          href: localePath(target, locale),
          storyHref: localePath(`/news/${entry.id}`, locale),
          model,
          precision: view.precision,
          systems: entry.compare?.gpus ?? [entry.snapshot!.system],
          before: entry.compare?.before ?? null,
          after: entry.compare?.after ?? entry.snapshot?.date ?? null,
        },
      ];
    });
}
