import { ArrowRight, ArrowUpRight, Calculator, ChartSpline, Cpu } from 'lucide-react';

import { ABOUT_CONTENT } from '@/components/about/about-content';
import {
  agentxCopy,
  AMAZON_RESULT_MARK,
  LANDING_HARDWARE_RESULTS,
  ledgerSubtitle,
  ledgerTitle,
  MODEL_LOGOS,
  VENDOR_MARKS,
} from '@/components/compare/agentx-compare-hero';
import { CompareIndexTrackedLink } from '@/components/compare/compare-index-tracked-link';
import { LandingPageAnalytics, LandingTrackedLink } from '@/components/landing/landing-analytics';
import { LatestNews } from '@/components/landing/latest-news';
import {
  newsAboutCopy,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
  WEEKLY_DATAPOINTS,
} from '@/components/news/news-about';
import { NEWS_LABELS } from '@/components/news/news-dialog-footer';
import { NewsLogo } from '@/components/news/news-logo';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { Stat } from '@/components/ui/stat';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { formatBlogDate } from '@/lib/blog/blog';
import { agentxDashboardHref, FEATURED_AGENTX_MODELS } from '@/lib/compare/compare-agentx';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { getAllNews, NEWS_TAGS, type NewsEntry } from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { AGENTX_ROUTE, getDashboardRoute } from '@/lib/routing/dashboard-routes';
import { ModelLauncher } from './launcher';
import type { Design } from './registry';

interface Localized {
  locale: Locale;
}

function Facts({ locale }: Localized) {
  const t = newsAboutCopy[locale];
  return (
    <dl className="ix-facts">
      <Stat label={t.chips} value={NEWS_ABOUT_FACTS.chips} valueFirst />
      <Stat label={t.models} value={NEWS_ABOUT_FACTS.models} valueFirst />
      <Stat label={t.weekly} value={`${WEEKLY_DATAPOINTS.toLocaleString(locale)}+`} valueFirst />
    </dl>
  );
}

function Endorsements({ locale }: Localized) {
  return (
    <LandingTrackedLink
      className="ix-endorse"
      href={localePath('/quotes', locale)}
      analyticsEvent="quote_carousel_see_more_clicked"
    >
      <span aria-hidden>
        {NEWS_ABOUT_ENDORSERS.map(({ name, logo }) => (
          <img key={name} src={`/logos/${logo}`} alt="" width={36} height={36} />
        ))}
      </span>
      {newsAboutCopy[locale].endorsed}
    </LandingTrackedLink>
  );
}

function Actions({ locale, calculator = false }: Localized & { calculator?: boolean }) {
  const t = agentxCopy[locale];
  const first = FEATURED_AGENTX_MODELS[0];
  return (
    <div className="ix-actions">
      <CompareIndexTrackedLink
        className="ix-primary"
        appNavigation
        href={agentxDashboardHref(locale, first)}
        analyticsEvent="compare_agentx_dashboard_clicked"
        analyticsTarget={first.slug}
        analyticsSurface="landing"
      >
        <ChartSpline size={18} aria-hidden />
        {t.dashboard}
        <ArrowRight size={18} aria-hidden />
      </CompareIndexTrackedLink>
      {calculator ? (
        <CompareIndexTrackedLink
          className="ix-secondary"
          appNavigation
          href={localePath(getDashboardRoute('profit-estimator-per-gigawatt').path, locale)}
          analyticsEvent="compare_agentx_revenue_calculator_clicked"
          analyticsSurface="landing"
        >
          <Calculator size={17} aria-hidden />
          {t.revenueCalculator}
        </CompareIndexTrackedLink>
      ) : (
        <LandingTrackedLink
          className="ix-secondary"
          href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
          analyticsEvent="landing_methodology_clicked"
        >
          {newsAboutCopy[locale].methodology}
          <ArrowUpRight size={17} aria-hidden />
        </LandingTrackedLink>
      )}
    </div>
  );
}

function Results({ locale, models = false }: Localized & { models?: boolean }) {
  const t = agentxCopy[locale];
  return (
    <section className="ix-results">
      <h2>{models ? t.ledgerTitle : t.title}</h2>
      <div>
        {models
          ? FEATURED_AGENTX_MODELS.map((model) => (
              <CompareIndexTrackedLink
                key={model.slug}
                href={agentxDashboardHref(locale, model)}
                analyticsEvent="compare_agentx_model_clicked"
                analyticsTarget={model.slug}
                analyticsSurface="landing"
                appNavigation
              >
                {MODEL_LOGOS[model.slug] && (
                  <img src={MODEL_LOGOS[model.slug]} width={32} height={32} alt="" />
                )}
                <span>
                  {ledgerTitle(model.label)}
                  <small>{ledgerSubtitle(model.label, locale)}</small>
                </span>
                <ArrowUpRight aria-hidden size={18} />
              </CompareIndexTrackedLink>
            ))
          : LANDING_HARDWARE_RESULTS.map((result) => {
              const mark =
                result.vendor === AMAZON_RESULT_MARK.name
                  ? AMAZON_RESULT_MARK
                  : VENDOR_MARKS.find((vendor) => vendor.name === result.vendor);
              return (
                <CompareIndexTrackedLink
                  key={result.id}
                  href={localePath(result.href, locale)}
                  analyticsEvent={result.analyticsEvent}
                  analyticsTarget={result.model}
                  analyticsSurface="landing"
                  appNavigation
                >
                  {mark && (
                    <svg aria-hidden viewBox={mark.viewBox} width={32} height={32}>
                      {mark.paths.map((path) => (
                        <path key={path.d} d={path.d} fill={path.fill} />
                      ))}
                    </svg>
                  )}
                  <span>
                    {locale === 'zh' ? result.titleZh : result.title}
                    <small>
                      {locale === 'zh' && 'subtitleZh' in result
                        ? result.subtitleZh
                        : result.subtitle}
                    </small>
                  </span>
                  <ArrowUpRight aria-hidden size={18} />
                </CompareIndexTrackedLink>
              );
            })}
      </div>
    </section>
  );
}

function Headline({ locale, entry }: Localized & { entry: NewsEntry }) {
  return (
    <LandingTrackedLink
      className="ix-headline"
      href={localePath(`/news/${entry.id}`, locale)}
      analyticsEvent="landing_news_item_clicked"
    >
      <span>
        <NewsLogo {...newsLogos(entry)} />
        {NEWS_TAGS[entry.tag][locale]}
        <time dateTime={entry.date}>{formatBlogDate(entry.date, locale)}</time>
      </span>
      <h2>
        {entry[locale].title} <ArrowUpRight aria-hidden size={22} />
      </h2>
    </LandingTrackedLink>
  );
}

function Cover({ design, locale }: Localized & { design: Design }) {
  const latest = getAllNews();
  const t = newsAboutCopy[locale];
  const a = agentxCopy[locale];
  const news = NEWS_LABELS[locale];
  const about = ABOUT_CONTENT[locale];
  switch (design) {
    case 1: {
      return (
        <div className="ix-foundry">
          <div>
            <h1>{t.title}</h1>
            <Actions locale={locale} />
            <Endorsements locale={locale} />
          </div>
          <Facts locale={locale} />
        </div>
      );
    }
    case 2: {
      return (
        <div className="ix-journal">
          <div className="ix-mast">
            <h1>InferenceX</h1>
            <p>{t.title}</p>
            <Actions locale={locale} calculator />
          </div>
          <div className="ix-lead">
            <div className="ix-plate" />
            <Headline entry={latest[0]} locale={locale} />
          </div>
          <section>
            <LandingTrackedLink
              className="ix-link"
              href={localePath('/news', locale)}
              analyticsEvent="landing_news_all_clicked"
            >
              {news.title}
              <ArrowRight aria-hidden size={18} />
            </LandingTrackedLink>
            {latest.slice(1, 4).map((entry) => (
              <Headline entry={entry} key={entry.id} locale={locale} />
            ))}
          </section>
          <Facts locale={locale} />
        </div>
      );
    }
    case 3: {
      return (
        <div className="ix-control">
          <div className="ix-blueprint">
            <span>
              <Cpu aria-hidden size={19} /> InferenceX / AgentX
            </span>
            <h1>{a.title}</h1>
            <Actions locale={locale} calculator />
          </div>
          <Facts locale={locale} />
          <Results locale={locale} />
          <Results locale={locale} models />
        </div>
      );
    }
    case 4: {
      return (
        <div className="ix-orbit">
          <div className="ix-rings" aria-hidden>
            {[...new Set(Object.values(MODEL_LOGOS))].slice(0, 6).map((src) => (
              <img width={70} height={70} key={src} alt="" src={src} />
            ))}
          </div>
          <h1>{a.title}</h1>
          <p>{about.summary}</p>
          <ModelLauncher
            label={a.ledgerTitle}
            action={a.modelAction}
            choices={FEATURED_AGENTX_MODELS.map((model) => ({
              title: ledgerTitle(model.label),
              href: agentxDashboardHref(locale, model),
            }))}
          />
          <Endorsements locale={locale} />
          <Facts locale={locale} />
        </div>
      );
    }
    case 5: {
      return (
        <div className="ix-mosaic">
          <section className="ix-chip">
            <h1>{a.title}</h1>
            <Actions locale={locale} />
          </section>
          <Facts locale={locale} />
          <Headline locale={locale} entry={latest[0]} />
          <Endorsements locale={locale} />
          <LandingTrackedLink
            className="ix-calc"
            appNavigation
            href={localePath(getDashboardRoute('profit-estimator-per-gigawatt').path, locale)}
            analyticsEvent="compare_agentx_revenue_calculator_clicked"
          >
            <Calculator aria-hidden size={32} />
            <span>
              {a.revenueCalculator}
              <ArrowUpRight size={24} aria-hidden />
            </span>
          </LandingTrackedLink>
        </div>
      );
    }
    case 6: {
      return (
        <div className="ix-index">
          <h1>
            Inference<span>X</span>
          </h1>
          <div className="ix-poster">
            <h2>{t.title}</h2>
            <Actions locale={locale} calculator />
          </div>
          <Facts locale={locale} />
          <Endorsements locale={locale} />
        </div>
      );
    }
  }
}

export function DesignHome({ design, locale }: Localized & { design: Design }) {
  return (
    <main className="ix-home container mx-auto px-4 lg:px-8">
      <LandingPageAnalytics />
      <div {...analyticsPlacement('landing_hero')}>
        <Cover design={design} locale={locale} />
      </div>
      {design !== 3 && <Results locale={locale} />}
      <LatestNews locale={locale} />
      {design !== 3 && <Results locale={locale} models />}
      <SupportersBar locale={locale} placement="landing_section" />
    </main>
  );
}
