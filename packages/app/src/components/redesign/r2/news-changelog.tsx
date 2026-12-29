import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews } from '@/lib/news/news';

import { ChangelogRow } from './what-changed';

const STRINGS = {
  en: {
    title: 'Dated changelog',
    note: 'Every result, newest first. Each row opens the comparison it published.',
    rail: 'Recent changes',
    all: 'Full changelog',
  },
  zh: {
    title: '按日期排列的变更记录',
    note: '每条结果按时间倒序排列，每行都指向它发布的对比视图。',
    rail: '最近变化',
    all: '完整变更记录',
  },
} as const;

/** The news index as a dated changelog with deltas and a link to the published comparison. */
export function NewsChangelog({ locale, limit = 40 }: { locale: Locale; limit?: number }) {
  const t = STRINGS[locale];
  const entries = getAllNews().slice(0, limit);
  if (entries.length === 0) return null;
  return (
    <section data-r2="changelog">
      <header data-r2="changelog-head">
        <h2>{t.title}</h2>
        <p>{t.note}</p>
      </header>
      <ol data-r2="changelog-list">
        {entries.map((entry) => (
          <ChangelogRow key={entry.id} entry={entry} locale={locale} />
        ))}
      </ol>
    </section>
  );
}

/** A compact rail for the article page, so a reader can move to the next dated change. */
export function NewsChangelogRail({ locale, limit = 6 }: { locale: Locale; limit?: number }) {
  const t = STRINGS[locale];
  const entries = getAllNews().slice(0, limit);
  if (entries.length === 0) return null;
  return (
    <aside data-r2="rail">
      <header data-r2="rail-head">
        <b>{t.rail}</b>
        <a href={localePath('/news', locale)}>{t.all}</a>
      </header>
      <ol data-r2="changelog-list" data-compact="true">
        {entries.map((entry) => (
          <ChangelogRow key={entry.id} entry={entry} locale={locale} showCompare={false} />
        ))}
      </ol>
    </aside>
  );
}
