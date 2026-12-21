'use client';

import { ArrowLeft, ArrowRight, ArrowUpRight, Rss } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel } from '@/lib/catalog/data-mappings';
import { toModel } from '@/lib/compare/compare-enum-coerce';
import { isZhPathname, localePath, type Locale } from '@/lib/i18n/i18n';
import {
  getAllNews,
  NEWS_TAGS,
  newsEntryHref,
  type NewsEntry,
  type NewsTag,
} from '@/lib/news/news';
import { headlineDelta } from '@/lib/redesign/question';

import type { UivSlotProps } from '../registry';
import { formatDay, OQ } from './strings';

/** The comparison or dashboard view an entry published, in the reader's language. */
function entryTarget(entry: NewsEntry, locale: Locale): string | undefined {
  const target = newsEntryHref(entry);
  return target?.startsWith('/') && !isZhPathname(target) ? localePath(target, locale) : target;
}

/** Facts the entry itself records: the model, the systems and the dates it compares. */
function entryFacts(entry: NewsEntry, locale: Locale): string[] {
  const view = entry.compare ?? entry.snapshot;
  if (!view) return [];
  const model = toModel(view.model);
  const facts = [model ? getModelLabel(model) : view.model];
  if ('system' in view) {
    facts.push(getHardwareConfig(view.system, view.model).label, formatDay(view.date, locale));
  } else {
    // Two setups of one chip share a label, so name each chip once.
    const chips = [...new Set(view.gpus.map((gpu) => getHardwareConfig(gpu, view.model).label))];
    facts.push(...chips.slice(0, 2));
    if (chips.length > 2) facts.push(`+${chips.length - 2}`);
    facts.push(`${formatDay(view.before, locale, false)} → ${formatDay(view.after, locale)}`);
  }
  return facts;
}

function monthLabel(date: string, locale: Locale): string {
  return new Date(`${date.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(
    locale === 'zh' ? 'zh-CN' : 'en-US',
    { year: 'numeric', month: 'long', timeZone: 'UTC' },
  );
}

function ChangeRow({ entry, locale }: { entry: NewsEntry; locale: Locale }) {
  const t = OQ[locale];
  const { title, summary } = entry[locale];
  const delta = headlineDelta(title);
  const target = entryTarget(entry, locale);
  const facts = entryFacts(entry, locale);
  const measured = Boolean(entry.compare ?? entry.snapshot);
  return (
    <li id={entry.id} className="oq-log-row" data-testid="oq-log-row" data-tag={entry.tag}>
      <time className="oq-log-date" dateTime={entry.date}>
        {formatDay(entry.date, locale, false)}
      </time>
      <span className="oq-delta oq-log-delta" data-empty={delta ? undefined : ''}>
        {delta ?? NEWS_TAGS[entry.tag][locale]}
      </span>
      <div className="oq-log-body">
        <h3 className="oq-log-title">
          <Link href={localePath(`/news/${entry.id}`, locale)} prefetch={false}>
            {title}
          </Link>
        </h3>
        <p className="oq-log-summary">{summary}</p>
        <div className="oq-log-meta">
          {delta && <span className="oq-fact">{NEWS_TAGS[entry.tag][locale]}</span>}
          {facts.map((fact) => (
            <span key={fact} className="oq-fact">
              {fact}
            </span>
          ))}
        </div>
      </div>
      <div className="oq-log-actions">
        {target && measured && (
          <a href={target} className="oq-chip-button" data-testid="oq-log-open">
            {t.openComparison}
            <ArrowUpRight aria-hidden className="size-3.5" />
          </a>
        )}
        <Link
          href={localePath(`/news/${entry.id}`, locale)}
          prefetch={false}
          className="oq-chip-button"
        >
          {t.story}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>
    </li>
  );
}

/** The news index as a dated changelog: delta first, then the headline, then the exact view. */
export function NewsIndex({ locale }: UivSlotProps) {
  const t = OQ[locale];
  const entries = useMemo(() => getAllNews(), []);
  const [tag, setTag] = useState<NewsTag | null>(null);
  const tags = useMemo(() => {
    const counts = new Map<NewsTag, number>();
    for (const entry of entries) counts.set(entry.tag, (counts.get(entry.tag) ?? 0) + 1);
    return [...counts].toSorted((a, b) => b[1] - a[1]);
  }, [entries]);
  const measured = useMemo(
    () => entries.filter((entry) => headlineDelta(entry[locale].title) !== null).length,
    [entries, locale],
  );
  const months = useMemo(() => {
    const groups = new Map<string, NewsEntry[]>();
    for (const entry of entries) {
      if (tag && entry.tag !== tag) continue;
      const month = entry.date.slice(0, 7);
      groups.set(month, [...(groups.get(month) ?? []), entry]);
    }
    return [...groups];
  }, [entries, tag]);
  const latest = entries[0];
  return (
    <main className="oq-log container mx-auto px-4 pb-12 lg:px-8" data-testid="oq-news-index">
      <header className="oq-question">
        <p className="oq-kicker">{t.changelogTitle}</p>
        <h1 className="oq-headline">
          {locale === 'zh' ? (
            <>
              共 <b className="oq-num">{entries.length}</b> 条带日期的变化，其中{' '}
              <b className="oq-num">{measured}</b> 条的标题给出了实测差值。
            </>
          ) : (
            <>
              <b className="oq-num">{entries.length}</b> dated changes,{' '}
              <b className="oq-num">{measured}</b> with a measured delta in the headline.
            </>
          )}
        </h1>
        {latest && (
          <p className="oq-fineprint">
            {locale === 'zh' ? '最近一条：' : 'Latest: '}
            <time dateTime={latest.date}>{formatDay(latest.date, locale)}</time>
            {' · '}
            <a href="/news/feed.xml" className="oq-link">
              <Rss aria-hidden className="size-3.5" />
              RSS
            </a>
          </p>
        )}
        <div className="oq-tabs oq-log-tags" role="group" aria-label={t.filters}>
          <button
            type="button"
            className="oq-tab"
            aria-pressed={tag === null}
            onClick={() => setTag(null)}
          >
            {t.all} <span className="oq-count">{entries.length}</span>
          </button>
          {tags.map(([key, count]) => (
            <button
              key={key}
              type="button"
              className="oq-tab"
              aria-pressed={tag === key}
              data-testid={`oq-log-tag-${key}`}
              onClick={() => setTag(tag === key ? null : key)}
            >
              {NEWS_TAGS[key][locale]} <span className="oq-count">{count}</span>
            </button>
          ))}
        </div>
      </header>
      {months.map(([month, rows]) => (
        <section key={month} className="oq-log-month">
          <h2 className="oq-log-month-title">
            {monthLabel(month, locale)}
            <span className="oq-count">{rows.length}</span>
          </h2>
          <ol className="oq-log-rows">
            {rows.map((entry) => (
              <ChangeRow key={entry.id} entry={entry} locale={locale} />
            ))}
          </ol>
        </section>
      ))}
    </main>
  );
}

/** The top of a news story: when, how much, what was compared, and the exact view it reports. */
export function NewsDetailTop({ locale, slug }: UivSlotProps) {
  const t = OQ[locale];
  const entries = useMemo(() => getAllNews(), []);
  const index = entries.findIndex((entry) => entry.id === slug);
  const entry = entries[index];
  if (!entry) return null;
  const { title } = entry[locale];
  const delta = headlineDelta(title);
  const target = entryTarget(entry, locale);
  const facts = entryFacts(entry, locale);
  const newer = entries[index - 1];
  const older = entries[index + 1];
  return (
    <header className="oq-story" data-testid="oq-news-top">
      <div className="oq-story-crumbs">
        <Link
          href={`${localePath('/news', locale)}#${entry.id}`}
          prefetch={false}
          className="oq-link"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          {t.changelogTitle}
        </Link>
        <time dateTime={entry.date}>{formatDay(entry.date, locale)}</time>
        <span className="oq-fact">{NEWS_TAGS[entry.tag][locale]}</span>
      </div>
      <div className="oq-story-head">
        {delta && (
          <span className="oq-story-delta" data-testid="oq-news-delta">
            {delta}
          </span>
        )}
        <h1 className="oq-story-title">{title}</h1>
      </div>
      {facts.length > 0 && (
        <div className="oq-log-meta" data-testid="oq-news-facts">
          {facts.map((fact) => (
            <span key={fact} className="oq-fact">
              {fact}
            </span>
          ))}
        </div>
      )}
      <div className="oq-story-actions">
        {target && (entry.compare ?? entry.snapshot) && (
          <a href={target} className="oq-primary-button" data-testid="oq-news-open">
            {t.openExact}
            <ArrowUpRight aria-hidden className="size-4" />
          </a>
        )}
        <span className="oq-story-steps">
          {older && (
            <Link
              href={localePath(`/news/${older.id}`, locale)}
              prefetch={false}
              className="oq-chip-button"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              {t.older}
            </Link>
          )}
          {newer && (
            <Link
              href={localePath(`/news/${newer.id}`, locale)}
              prefetch={false}
              className="oq-chip-button"
            >
              {t.newer}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          )}
        </span>
      </div>
    </header>
  );
}
