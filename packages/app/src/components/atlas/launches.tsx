import { ArrowRight, ArrowUpRight, Radio, ChartSpline } from 'lucide-react';
import { NewsAbout } from '@/components/news/news-about';
import { NewsLogo } from '@/components/news/news-logo';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, newsEntryHref, type NewsEntry, NEWS_TAGS } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { ChartLead } from './gate';

export function EvidenceLink({ entry, locale }: { entry: NewsEntry; locale: Locale }) {
  const href = newsEntryHref(entry);
  if (!href || !(entry.compare || entry.snapshot)) return null;
  return (
    <a
      className="atlas-evidence"
      data-news-event="news_dashboard_clicked"
      href={localePath(href, locale)}
    >
      <ChartSpline size={15} />
      {locale === 'zh' ? '打开对比' : 'Open comparison'}
      <ArrowUpRight size={14} />
    </a>
  );
}

export function AtlasLanding({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const entries = getAllNews();
  const latest = entries[0];
  const launches = entries.filter((e) => e.compare || e.snapshot).slice(0, 3);
  return (
    <main className="atlas-landing">
      {latest && (
        <div className="atlas-ticker">
          <a className="atlas-width" href={localePath(`/news/${latest.id}`, locale)}>
            <b>
              <Radio size={16} />
              {zh ? '最新动态' : 'What changed'}
            </b>
            <time>{latest.date}</time>
            <span>{latest[locale].title}</span>
            <ArrowRight size={16} />
          </a>
        </div>
      )}
      <div className="atlas-width">
        <ChartLead proof={<NewsAbout locale={locale} />} />
        <section className="atlas-launches">
          <div className="atlas-section">
            <h2>{zh ? '最新测试结果' : 'Latest results'}</h2>
            <a href={localePath('/news', locale)}>
              {zh ? '全部动态' : 'All news'} <ArrowRight size={15} />
            </a>
          </div>
          <div className="atlas-cards">
            {launches.map((entry) => (
              <article key={entry.id}>
                <div className="atlas-story-info">
                  <NewsLogo {...newsLogos(entry)} />
                  <span>{NEWS_TAGS[entry.tag][locale]}</span>
                  <time>{entry.date}</time>
                </div>
                <h3>
                  <a href={localePath(`/news/${entry.id}`, locale)}>{entry[locale].title}</a>
                </h3>
                <EvidenceLink entry={entry} locale={locale} />
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
