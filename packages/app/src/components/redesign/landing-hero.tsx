import { ArrowRight, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';

import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';

import { variantName, type UiVariant } from './registry';

const STRINGS = {
  en: {
    dashboard: 'Explore the dashboard',
    journal: 'Latest benchmark updates',
    index: 'Design direction',
    open: 'Open',
  },
  zh: {
    dashboard: '查看仪表板',
    journal: '最新基准测试动态',
    index: '设计方向',
    open: '打开',
  },
} as const;

const format = (value: number, locale: Locale) =>
  value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');

export function RedesignLandingHero({ locale, variant }: { locale: Locale; variant: UiVariant }) {
  const t = NEWS_ABOUT_COPY[locale];
  const s = STRINGS[locale];
  const stats = [
    [format(NEWS_ABOUT_FACTS.chips, locale), t.chips],
    [format(NEWS_ABOUT_FACTS.models, locale), t.models],
    [`${format(WEEKLY_DATAPOINTS, locale)}+`, t.weekly],
  ];
  const dashboardHref = localePath(`${getDashboardRoute('inference').path}/deepseek-r1`, locale);

  return (
    <section className="redesign-hero" aria-labelledby={`redesign-title-v${variant}`}>
      <div className="redesign-hero-media" aria-hidden="true">
        <img src="/brand/social/home.jpg" alt="" width="1200" height="630" />
        <span className="redesign-hero-media-rule" />
      </div>

      <div className="redesign-hero-copy">
        <div className="redesign-hero-kicker">
          <span>{s.index}</span>
          <span className="redesign-hero-number">0{variant}</span>
          <span>{variantName(variant, locale)}</span>
        </div>
        <h1 id={`redesign-title-v${variant}`}>{t.title}</h1>
        <p className="redesign-hero-intro">{t.intro}</p>
        <div className="redesign-hero-actions">
          <Link className="redesign-button redesign-button-primary" href={dashboardHref}>
            {s.dashboard}
            <ArrowRight aria-hidden="true" />
          </Link>
          <Link
            className="redesign-button redesign-button-secondary"
            href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
          >
            {t.methodology}
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </div>

      <dl className="redesign-hero-stats">
        {stats.map(([value, label], index) => (
          <div key={label} className="redesign-stat">
            <span className="redesign-stat-index" aria-hidden="true">
              0{index + 1}
            </span>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="redesign-hero-endorsers">
        <ul aria-hidden="true">
          {NEWS_ABOUT_ENDORSERS.map((company) => (
            <li key={company.name}>
              <img src={`/logos/${company.logo}`} alt="" />
            </li>
          ))}
        </ul>
        <p>{t.endorsed}</p>
      </div>

      <Link className="redesign-hero-journal" href={localePath('/news', locale)}>
        <span>{s.journal}</span>
        <span>
          {s.open} <ArrowRight aria-hidden="true" />
        </span>
      </Link>
    </section>
  );
}
