import { ArrowDown, ArrowUp, ArrowUpRight } from 'lucide-react';

import { JsonLd } from '@/components/seo/json-ld';
import { Heading } from '@/components/ui/heading';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import {
  ARTICLE_H2_CLASS,
  READING_LINK_CLASS,
  READING_PAGE_CLASS,
  READING_TEXT_CLASS,
  READING_TOP_CLASS,
} from '@/components/ui/reading-layout';
import { Stat } from '@/components/ui/stat';
import { localeTag, type Locale, ZH_LANG_TAG } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import { AboutAnchor } from './about-anchor';
import { ABOUT_CONTENT } from './about-content';
import { AgentXFaq } from './agentx-faq';
import { buildFaqJsonLd, FaqList } from './faq';
import { FAQ_ITEMS } from './faq-data';
import { FAQ_ITEMS_ZH } from './faq-data-zh';
import { BENCHMARKED_CHIP_COUNT, GENERATED_FAQ_DATA } from './faq-shared';
import { PromoVideo } from './promo-video';

const STRINGS = {
  en: {
    contents: 'On this page',
    coverage: 'Benchmark coverage',
    purpose: 'What we measure',
    chips: 'Chips',
    models: 'Models',
    frameworks: 'Frameworks',
    faq: 'FAQ',
    faqTitle: 'Frequently Asked Questions',
    top: 'Back to top',
  },
  zh: {
    contents: '本页目录',
    coverage: '基准测试覆盖范围',
    purpose: '测试内容',
    chips: '芯片',
    models: '模型',
    frameworks: '框架',
    faq: '常见问题',
    faqTitle: '常见问题',
    top: '返回顶部',
  },
} as const;

// One tick per item in the linked list. Group in fives on a common scale.
const tickX = (index: number) => index * 5 + Math.floor(index / 5) * 2;

function BenchmarkCoverage({ locale }: { locale: Locale }) {
  const t = STRINGS[locale];
  const facts = [
    { target: 'faq-chips', label: t.chips, value: BENCHMARKED_CHIP_COUNT },
    { target: 'faq-models', label: t.models, value: GENERATED_FAQ_DATA.modelNames.length },
    {
      target: 'faq-frameworks-configurations',
      label: t.frameworks,
      value: GENERATED_FAQ_DATA.frameworkNames.length,
    },
  ];
  const width = tickX(Math.max(...facts.map((fact) => fact.value), 1) - 1) + 3;
  return (
    <div>
      <h2 id="coverage-title" className="mb-2 text-sm font-medium text-muted-foreground">
        {t.coverage}
      </h2>
      <dl
        aria-labelledby="coverage-title"
        className="grid grid-cols-[max-content_minmax(0,1fr)_max-content] gap-x-4 border-y border-border sm:gap-x-6"
      >
        {facts.map(({ target, label, value }) => (
          <Stat
            key={target}
            className="group relative col-span-full grid min-h-11 grid-cols-subgrid items-center border-b border-border last:border-0"
            label={
              <AboutAnchor
                target={target}
                className="flex items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 after:absolute after:inset-0 group-hover:text-brand-fill group-hover:underline"
              >
                {label}
                <ArrowDown aria-hidden className="size-3.5 text-brand-fill" />
              </AboutAnchor>
            }
            valueClassName="col-span-2 mt-0 grid grid-cols-subgrid items-center text-right text-xl font-semibold"
            value={
              <>
                <svg
                  viewBox={`0 0 ${width} 16`}
                  preserveAspectRatio="none"
                  className="h-4 w-full text-brand-fill"
                  aria-hidden="true"
                >
                  {Array.from({ length: value }, (_, index) => (
                    <rect key={index} x={tickX(index)} width="3" height="16" fill="currentColor" />
                  ))}
                </svg>
                <span>{value}</span>
              </>
            }
          />
        ))}
      </dl>
    </div>
  );
}

function Reproducibility({ locale }: { locale: Locale }) {
  const content = ABOUT_CONTENT[locale].reproducibility;
  return (
    <section
      id="reproducibility"
      aria-labelledby="reproducibility-title"
      className="scroll-mt-24 border-t border-border pt-6 md:pt-8"
    >
      <h2 id="reproducibility-title" className={ARTICLE_H2_CLASS}>
        {content.title}
      </h2>
      <p className="mt-3">{content.intro}</p>
      <ol className="mt-5 divide-y divide-border">
        {content.steps.map((step, index) => (
          <li key={step.title} className="flex gap-4 py-4 first:pt-0">
            <span aria-hidden className="shrink-0 font-medium text-muted-foreground tabular-nums">
              {String(index + 1).padStart(2, '0')}
            </span>
            <div>
              <strong className="font-semibold">{step.title}</strong>
              <p className="mt-1">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-x-6 border-t border-border pt-2">
        {content.links.map(({ href, label }) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-fill hover:underline"
          >
            {label}
            <ArrowUpRight aria-hidden className="size-4 shrink-0" />
          </a>
        ))}
      </div>
    </section>
  );
}

export function AboutArticle({ locale }: { locale: Locale }) {
  const about = ABOUT_CONTENT[locale];
  const t = STRINGS[locale];
  const faq = locale === 'zh' ? FAQ_ITEMS_ZH : FAQ_ITEMS;
  const contents = [
    { target: 'agentx', label: 'AgentX' },
    { target: 'reproducibility', label: about.reproducibility.title },
    { target: 'faq', label: t.faq },
  ];

  return (
    <main
      lang={localeTag(locale)}
      className={cn(
        READING_PAGE_CLASS,
        READING_TOP_CLASS,
        'grid grid-cols-[minmax(0,var(--container-measure))] justify-center px-4 pb-8 lg:grid-cols-[minmax(0,var(--container-measure))_12rem] lg:justify-between lg:gap-x-10',
      )}
    >
      <JsonLd data={buildFaqJsonLd(faq, locale === 'zh' ? ZH_LANG_TAG : undefined)} />
      <header
        id="about"
        className="grid scroll-mt-24 items-center gap-6 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-x-16 lg:border-b lg:border-border lg:pb-10"
      >
        <div>
          <Heading as="h1" level="page" className="text-title">
            {about.title}
          </Heading>
          <p className="mt-3 max-w-lg text-lg leading-snug text-pretty text-muted-foreground lg:mt-4 lg:text-xl">
            {about.heading}
          </p>
        </div>
        <BenchmarkCoverage locale={locale} />
      </header>
      <nav
        aria-label={t.contents}
        className="mt-1 flex flex-wrap items-center gap-x-4 text-sm sm:gap-x-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-2 lg:mt-10 lg:flex-col lg:items-stretch lg:self-start lg:border-l lg:border-border lg:pl-5"
      >
        <span className="hidden font-semibold lg:mb-2 lg:block">{t.contents}</span>
        {contents.map(({ target, label }) => (
          <AboutAnchor
            key={target}
            target={target}
            className="inline-flex min-h-11 min-w-11 items-center font-medium text-brand-fill underline decoration-brand-fill/30 underline-offset-4 hover:decoration-brand-fill"
          >
            {label}
          </AboutAnchor>
        ))}
      </nav>
      <article
        className={cn(
          READING_TEXT_CLASS,
          'mt-5 min-w-0 space-y-7 wrap-anywhere md:mt-10 md:space-y-10 lg:col-start-1 lg:row-start-2',
        )}
      >
        <div className="space-y-4">
          <h2 className={ARTICLE_H2_CLASS}>{t.purpose}</h2>
          <p>
            <strong className="font-semibold">InferenceX&trade;</strong>
            {about.description}
          </p>
          <p>{about.intro}</p>
          <p>
            {about.adoption}{' '}
            <IntentPrefetchLink
              href={about.articles[0].href}
              className={cn(READING_LINK_CLASS, 'whitespace-nowrap')}
            >
              {about.articles[0].label}
            </IntentPrefetchLink>
            {locale === 'zh' ? ' 和 ' : ' and '}
            <IntentPrefetchLink
              href={about.articles[1].href}
              className={cn(READING_LINK_CLASS, 'whitespace-nowrap')}
            >
              {about.articles[1].label}
            </IntentPrefetchLink>
            {locale === 'zh' ? '。' : '.'}
          </p>
        </div>
        <PromoVideo />
        <AgentXFaq locale={locale} />
        <Reproducibility locale={locale} />
        <FaqList title={t.faqTitle} items={faq} />
        <AboutAnchor
          target="about"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand-fill hover:underline"
        >
          <ArrowUp aria-hidden className="size-4" />
          {t.top}
        </AboutAnchor>
      </article>
    </main>
  );
}
