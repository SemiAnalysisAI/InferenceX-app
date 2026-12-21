import { ArrowRight, ArrowUpRight, Boxes, Gauge, LineChart } from 'lucide-react';
import Link from 'next/link';

import { AgentXCompareHero } from '@/components/compare/agentx-compare-hero';
import { LatestNews } from '@/components/landing/latest-news';
import {
  NEWS_ABOUT_COPY,
  NEWS_ABOUT_ENDORSERS,
  NEWS_ABOUT_FACTS,
} from '@/components/news/news-about';
import { SupportersBar } from '@/components/quotes/supporters-bar';
import { GITHUB_OWNER, GITHUB_REPO } from '@semianalysisai/inferencex-constants';
import { hasZhSibling, zhPath, type Locale } from '@/lib/i18n/i18n';
import { LANDING_META } from '@/lib/routing/tab-meta';
import { LANDING_META_ZH } from '@/lib/routing/tab-meta-zh';
import { PRIMARY_DASHBOARD_HREF } from '@/lib/redesign/nav-content';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';
import { cn } from '@/lib/shared/utils';

const REPO_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;

/** The site's own meta description, so the hero dek does not repeat the results panel copy. */
function heroDek(locale: Locale): string {
  return locale === 'zh' ? LANDING_META_ZH.description : LANDING_META.description;
}
const WEEKLY_DATAPOINTS = 1000;

function href(path: string, locale: Locale): string {
  return locale === 'zh' && hasZhSibling(path) ? zhPath(path) : path;
}

function factsFor(locale: Locale) {
  const number = (value: number) => value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US');
  const t = NEWS_ABOUT_COPY[locale];
  return [
    { value: number(NEWS_ABOUT_FACTS.chips), label: t.chips },
    { value: number(NEWS_ABOUT_FACTS.models), label: t.models },
    { value: `${number(WEEKLY_DATAPOINTS)}+`, label: t.weekly },
  ];
}

function EndorserRow({ locale, className }: { locale: Locale; className?: string }) {
  const t = NEWS_ABOUT_COPY[locale];
  return (
    <div className={cn('uiv-endorsers', className)} data-testid="uiv-endorsers">
      <ul className="uiv-endorser-logos" aria-hidden>
        {NEWS_ABOUT_ENDORSERS.map((company) => (
          <li key={company.name}>
            <img src={`/logos/${company.logo}`} alt="" width={32} height={32} />
          </li>
        ))}
      </ul>
      <p>{t.endorsed}</p>
    </div>
  );
}

function HeroCtas({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <div className={cn('uiv-ctas', className)}>
      <Link
        href={href(PRIMARY_DASHBOARD_HREF, locale)}
        prefetch={false}
        className="uiv-btn uiv-btn-primary"
      >
        {locale === 'zh' ? '打开仪表板' : 'Open the dashboard'}
        <ArrowRight aria-hidden />
      </Link>
      <Link
        href={href(`${AGENTX_ROUTE.path}/methodology`, locale)}
        prefetch={false}
        className="uiv-btn uiv-btn-ghost"
      >
        {NEWS_ABOUT_COPY[locale].methodology}
      </Link>
      <a
        href={REPO_URL}
        className="uiv-btn uiv-btn-quiet"
        target="_blank"
        rel="noopener noreferrer"
      >
        GitHub
        <ArrowUpRight aria-hidden />
      </a>
    </div>
  );
}

function FactsRow({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <dl className={cn('uiv-facts', className)}>
      {factsFor(locale).map((fact) => (
        <div key={fact.label} className="uiv-fact">
          <dt>{fact.value}</dt>
          <dd>{fact.label}</dd>
        </div>
      ))}
    </dl>
  );
}

const PILLARS = {
  en: [
    {
      icon: Gauge,
      title: 'The entire speed curve',
      body: 'We compare accelerator systems through the entire speed curve instead of a single point.',
    },
    {
      icon: LineChart,
      title: 'Normalized for power and TCO',
      body: 'Results are normalized by power and total cost of ownership, not only tokens per second.',
    },
    {
      icon: Boxes,
      title: 'One open standard',
      body: 'An open benchmark with published data, so results can be reproduced and audited.',
    },
  ],
  zh: [
    {
      icon: Gauge,
      title: '覆盖完整速度曲线',
      body: '我们在完整的速度曲线上比较加速器系统，而不是只看单点数据。',
    },
    {
      icon: LineChart,
      title: '按功耗与总拥有成本归一化',
      body: '结果按功耗和总拥有成本归一化，而不只是比较每秒 token 数。',
    },
    {
      icon: Boxes,
      title: '统一的开放标准',
      body: '开放基准测试与公开数据，结果可复现、可审计。',
    },
  ],
} as const;

function Pillars({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <div className={cn('uiv-pillars', className)}>
      {PILLARS[locale].map((pillar) => (
        <div key={pillar.title} className="uiv-pillar">
          <pillar.icon aria-hidden className="uiv-pillar-icon" />
          <h3>{pillar.title}</h3>
          <p>{pillar.body}</p>
        </div>
      ))}
    </div>
  );
}

function ResultsSection({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <section className={cn('uiv-results', className)}>
      <AgentXCompareHero locale={locale} headingLevel="h2" surface="landing" />
    </section>
  );
}

export function VariantLanding({ variant, locale }: { variant: number; locale: Locale }) {
  const t = NEWS_ABOUT_COPY[locale];

  return (
    <main className={cn('uiv-landing', `uiv-landing-${variant}`)}>
      {variant === 1 && (
        <>
          <section className="uiv-broad-masthead">
            <div className="uiv-container">
              <div className="uiv-broad-dateline">
                <span>
                  {locale === 'zh' ? '加速器系统基准测试' : 'Accelerator System Benchmarking'}
                </span>
                <span>{locale === 'zh' ? '每周更新' : 'Updated weekly'}</span>
                <span>{locale === 'zh' ? '开放数据' : 'Open data'}</span>
              </div>
              <h1 className="uiv-broad-headline">{t.title}</h1>
              <div className="uiv-broad-deck">
                <p className="uiv-broad-intro">{heroDek(locale)}</p>
                <FactsRow locale={locale} className="uiv-broad-facts" />
                <EndorserRow locale={locale} className="uiv-broad-endorsers" />
              </div>
              <HeroCtas locale={locale} className="uiv-broad-ctas" />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <SupportersBar locale={locale} placement="landing_section" />
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
          </div>
        </>
      )}

      {variant === 2 && (
        <>
          <section className="uiv-term-hero">
            <div className="uiv-container">
              <p className="uiv-term-cmd">
                <span aria-hidden>~/inferencex $</span> infx scan --accelerators --models
              </p>
              <h1 className="uiv-term-headline">{t.title}</h1>
              <p className="uiv-term-intro">{heroDek(locale)}</p>
              <dl className="uiv-term-facts">
                {factsFor(locale).map((fact, index) => (
                  <div key={fact.label} className="uiv-term-fact">
                    <dt>
                      <span aria-hidden>{String(index + 1).padStart(2, '0')}</span> {fact.label}
                    </dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
              <EndorserRow locale={locale} className="uiv-term-endorsers" />
              <HeroCtas locale={locale} />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 3 && (
        <>
          <section className="uiv-spot-hero">
            <img
              src="/brand/social/home.jpg"
              alt=""
              className="uiv-spot-image"
              width={1200}
              height={630}
            />
            <div className="uiv-spot-overlay" aria-hidden />
            <div className="uiv-container uiv-spot-inner">
              <p className="uiv-kicker">{locale === 'zh' ? '开放基准测试' : 'Open benchmark'}</p>
              <h1 className="uiv-spot-headline">{t.title}</h1>
              <p className="uiv-spot-intro">{heroDek(locale)}</p>
              <FactsRow locale={locale} className="uiv-spot-facts" />
              <EndorserRow locale={locale} className="uiv-spot-endorsers" />
              <HeroCtas locale={locale} />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <Pillars locale={locale} />
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 4 && (
        <>
          <section className="uiv-swiss-hero">
            <div className="uiv-container">
              <div className="uiv-swiss-grid">
                <p className="uiv-swiss-label">
                  <span className="uiv-swiss-dot" aria-hidden />
                  {locale === 'zh' ? '加速器系统基准测试' : 'Accelerator system benchmarking'}
                </p>
                <h1 className="uiv-swiss-headline">{t.title}</h1>
                <div className="uiv-swiss-right">
                  <p className="uiv-swiss-intro">{heroDek(locale)}</p>
                  <FactsRow locale={locale} className="uiv-swiss-facts" />
                  <HeroCtas locale={locale} className="uiv-swiss-ctas" />
                </div>
              </div>
              <div className="uiv-rule" />
              <EndorserRow locale={locale} className="uiv-swiss-endorsers" />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 5 && (
        <>
          <div className="uiv-container uiv-bento-hero">
            <section className="uiv-bento-lead">
              <p className="uiv-kicker">{locale === 'zh' ? '行业标准' : 'Industry standard'}</p>
              <h1>{t.title}</h1>
              <p>{heroDek(locale)}</p>
              <HeroCtas locale={locale} />
            </section>
            <div className="uiv-bento-stats">
              {factsFor(locale).map((fact, index) => (
                <div key={fact.label} className={cn('uiv-bento-stat', `uiv-tint-${index + 1}`)}>
                  <span className="uiv-bento-value">{fact.value}</span>
                  <span className="uiv-bento-label">{fact.label}</span>
                </div>
              ))}
            </div>
            <section className="uiv-bento-endorse">
              <EndorserRow locale={locale} />
            </section>
          </div>
          <div className="uiv-container uiv-stack">
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 6 && (
        <>
          <section className="uiv-mid-hero">
            <div className="uiv-container">
              <p className="uiv-mid-kicker">
                {locale === 'zh' ? '加速器系统基准测试' : 'Accelerator system benchmarking'}
              </p>
              <h1 className="uiv-mid-headline">{t.title}</h1>
              <p className="uiv-mid-intro">{heroDek(locale)}</p>
              <div className="uiv-mid-stats">
                {factsFor(locale).map((fact) => (
                  <div key={fact.label} className="uiv-mid-stat">
                    <span>{fact.value}</span>
                    <small>{fact.label}</small>
                  </div>
                ))}
              </div>
              <EndorserRow locale={locale} className="uiv-mid-endorsers" />
              <HeroCtas locale={locale} />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <Pillars locale={locale} className="uiv-mid-pillars" />
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 7 && (
        <>
          <section className="uiv-console-hero">
            <div className="uiv-container">
              <div className="uiv-console-head">
                <p className="uiv-console-eyebrow">
                  {locale === 'zh' ? '工作区 / 总览' : 'workspace / overview'}
                </p>
                <h1>{t.title}</h1>
                <p>{heroDek(locale)}</p>
                <HeroCtas locale={locale} />
              </div>
              <div className="uiv-console-pane">
                <div className="uiv-console-pane-head">
                  <span>{locale === 'zh' ? '覆盖范围' : 'coverage'}</span>
                  <span>{locale === 'zh' ? '实时数据' : 'live data'}</span>
                </div>
                <FactsRow locale={locale} className="uiv-console-facts" />
                <EndorserRow locale={locale} className="uiv-console-endorsers" />
              </div>
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}

      {variant === 8 && (
        <>
          <section className="uiv-poster-hero">
            <div className="uiv-container">
              <div className="uiv-poster-frame">
                <p className="uiv-poster-tag">
                  {locale === 'zh' ? '开放基准测试' : 'Open benchmark'}
                </p>
                <h1 className="uiv-poster-headline">{t.title}</h1>
                <p className="uiv-poster-intro">{heroDek(locale)}</p>
                <HeroCtas locale={locale} className="uiv-poster-ctas" />
              </div>
              <div className="uiv-poster-tiles">
                {factsFor(locale).map((fact) => (
                  <div key={fact.label} className="uiv-poster-tile">
                    <span>{fact.value}</span>
                    <small>{fact.label}</small>
                  </div>
                ))}
              </div>
              <EndorserRow locale={locale} className="uiv-poster-endorsers" />
            </div>
          </section>
          <div className="uiv-container uiv-stack">
            <ResultsSection locale={locale} />
            <LatestNews locale={locale} />
            <SupportersBar locale={locale} placement="landing_section" />
          </div>
        </>
      )}
    </main>
  );
}
