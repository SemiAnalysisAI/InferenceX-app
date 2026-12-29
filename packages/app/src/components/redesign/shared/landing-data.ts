import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';

import {
  AGENTX_HERO_STRINGS,
  AMAZON_RESULT_MARK,
  LANDING_HARDWARE_RESULTS,
  LANDING_HIDDEN_LEDGER_MODELS,
  ledgerSubtitle,
  ledgerTitle,
  VENDOR_MARKS,
} from '@/components/compare/agentx-compare-hero';
import { FOOTER_STRINGS } from '@/components/footer/footer';
import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about';
import { NEWS_LABELS } from '@/components/news/news-dialog-footer';
import { QUOTES } from '@/components/quotes/quotes-data';
import { getModelLogo, type Model } from '@/lib/catalog/data-mappings';
import { agentxDashboardHref, FEATURED_AGENTX_MODELS } from '@/lib/compare/compare-agentx';
import { type Locale, localePath, localeTag } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';

export interface VariantMark {
  viewBox: string;
  paths: readonly { d: string; fill: string }[];
}

export type VariantResult = ReturnType<typeof landingData>['results'][number];
export type VariantNews = ReturnType<typeof landingData>['news'][number];
export type VariantModel = ReturnType<typeof landingData>['models'][number];
export type LandingData = ReturnType<typeof landingData>;

function formatDate(date: string, locale: Locale, month: 'long' | 'short'): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(localeTag(locale), {
    year: 'numeric',
    month,
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Everything a variant landing page shows, read from the same registries and copy as the
 * production landing page, the news banner and the footer. Nothing here is new content.
 */
export function landingData(locale: Locale, newsCount = 8) {
  const hero = AGENTX_HERO_STRINGS[locale];
  const about = NEWS_ABOUT_COPY[locale];
  const number = (value: number) => value.toLocaleString(localeTag(locale));
  const prefix = locale === 'zh' ? '/zh' : '';
  return {
    locale,
    hero,
    about,
    newsLabels: NEWS_LABELS[locale],
    supportersLabel: FOOTER_STRINGS[locale].supporters,
    footer: FOOTER_STRINGS[locale],
    stats: [
      { value: number(NEWS_ABOUT_FACTS.chips), label: about.chips },
      { value: number(NEWS_ABOUT_FACTS.models), label: about.models },
      { value: `${number(WEEKLY_DATAPOINTS)}+`, label: about.weekly },
    ],
    endorsers: NEWS_ABOUT_ENDORSERS,
    results: LANDING_HARDWARE_RESULTS.map((result) => ({
      id: result.id,
      vendor: result.vendor,
      title: locale === 'zh' ? result.titleZh : result.title,
      subtitle: locale === 'zh' && 'subtitleZh' in result ? result.subtitleZh : result.subtitle,
      href: `${prefix}${result.href}`,
      model: result.model,
      analyticsEvent: result.analyticsEvent,
      isNew: 'isNew' in result && result.isNew,
      mark: (result.vendor === AMAZON_RESULT_MARK.name
        ? AMAZON_RESULT_MARK
        : VENDOR_MARKS.find((vendor) => vendor.name === result.vendor)!) as VariantMark,
    })),
    models: FEATURED_AGENTX_MODELS.map((model) => {
      const logo = getModelLogo(model.displayName as Model);
      return {
        slug: model.slug,
        title: ledgerTitle(model.label),
        subtitle: ledgerSubtitle(model.label, locale),
        href: agentxDashboardHref(locale, model),
        logo: logo ? `/logos/${logo}` : null,
        featured: !LANDING_HIDDEN_LEDGER_MODELS.has(model.slug),
      };
    }),
    news: getAllNews()
      .slice(0, newsCount)
      .map((entry) => ({
        id: entry.id,
        href: localePath(`/news/${entry.id}`, locale),
        title: entry[locale].title,
        summary: entry[locale].summary,
        date: formatDate(entry.date, locale, 'long'),
        shortDate: formatDate(entry.date, locale, 'short'),
        isoDate: entry.date,
        tag: NEWS_TAGS[entry.tag][locale],
        logos: newsLogos(entry),
      })),
    quotes: QUOTES.filter((quote) => quote.logo).map((quote) => ({
      text: (locale === 'zh' && quote.textZh) || quote.text,
      name: quote.name,
      title: (locale === 'zh' && quote.titleZh) || quote.title,
      org: quote.org,
      logo: `/logos/${quote.logo}`,
    })),
    links: {
      calculator: `${prefix}${getDashboardRoute('profit-estimator-per-gigawatt').path}`,
      dashboard: agentxDashboardHref(locale, FEATURED_AGENTX_MODELS[0]),
      dashboardModel: FEATURED_AGENTX_MODELS[0].slug,
      methodology: localePath(`${AGENTX_ROUTE.path}/methodology`, locale),
      news: localePath('/news', locale),
      quotes: localePath('/quotes', locale),
      about: localePath('/about', locale),
      repo: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`,
    },
  };
}
