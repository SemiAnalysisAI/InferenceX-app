import { SITE_NAME } from '@semianalysisai/inferencex-constants';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { buttonVariants } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import {
  READING_BACK_LINK_CLASS,
  READING_PAGE_CLASS,
  READING_TEXT_CLASS,
} from '@/components/ui/reading-layout';
import { analyticsPlacement } from '@/lib/analytics/placement';
import { formatBlogDate } from '@/lib/blog/blog';
import { getHardwareConfig } from '@/lib/catalog/constants';
import { getModelLabel, isModelVisible } from '@/lib/catalog/data-mappings';
import { toModel } from '@/lib/compare/compare-enum-coerce';
import { enAlternates, isZhPathname, localePath, zhAlternates, type Locale } from '@/lib/i18n/i18n';
import {
  getAllNews,
  newsEntryHref,
  NEWS_TAGS,
  NEWS_THUMBNAIL_SIZE,
  newsThumbnailUrl,
  type NewsEntry,
} from '@/lib/news/news';
import { newsLogos } from '@/lib/news/news-facets';
import { getDashboardRoute, DEFAULT_INFERENCE_MODEL_SLUG } from '@/lib/routing/dashboard-routes';
import {
  getInferenceModelBySlug,
  inferenceModelForPathname,
} from '@/lib/routing/inference-model-slug';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { cn } from '@/lib/shared/utils';
import { NewsAbout } from './news-about';
import { NewsChart } from './news-chart-lazy';
import { NewsClickTracking } from './news-click-tracking';
import { NewsLogo } from './news-logo';
import { NewsResultLead, resultLead } from './news-result-lead';
import { NewsSupporters } from './news-supporters';

export interface NewsPageProps {
  params: Promise<{ slug: string }>;
}
const entries = new Map(getAllNews().map((entry) => [entry.id, entry]));
const copy = {
  en: {
    back: 'All news',
    open: 'View original',
    article: 'Read the article',
    supporters: 'See the endorsement',
  },
  zh: {
    back: '全部动态',
    open: '查看原文',
    article: '阅读文章',
    supporters: '查看支持者寄语',
  },
};

export function newsMetadata(slug: string, locale: Locale): Metadata {
  const entry = entries.get(slug);
  if (!entry) notFound();
  const { title, summary: description } = entry[locale];
  const path = `/news/${entry.id}`;
  const alternates = locale === 'zh' ? zhAlternates(path) : enAlternates(path);
  return {
    title,
    description,
    alternates,
    ...socialMetadata({
      title: `${title} | ${SITE_NAME}`,
      description,
      url: alternates.canonical,
      locale,
      type: 'article',
      // Link previews use the same image as the RSS item and Slack post.
      images: [{ url: newsThumbnailUrl(entry.id), ...NEWS_THUMBNAIL_SIZE, alt: title }],
    }),
  };
}

function chartCaption({ compare, snapshot }: NewsEntry, locale: Locale) {
  const view = compare ?? snapshot;
  const zh = locale === 'zh';
  if (!view)
    return zh
      ? '每条曲线展示一个系统在不同请求负载下的表现。'
      : 'Each curve shows how one system performs as the request load changes.';
  const model = toModel(view.model);
  const label = model ? getModelLabel(model) : view.model;
  if ('system' in view) {
    const hardwareLabel = getHardwareConfig(view.system, view.model).label;
    const date = formatBlogDate(view.date, locale);
    return zh
      ? `高亮曲线表示 ${hardwareLabel} 在 ${date} 运行 ${label} 时的表现。`
      : `The highlighted curve shows ${hardwareLabel} running ${label} on ${date}.`;
  }
  const before = formatBlogDate(view.before, locale);
  const after = formatBlogDate(view.after, locale);
  return zh
    ? `两组曲线对比了 ${label} 在${before}和${after}的测试结果。`
    : `The curves compare ${label} results from ${before} and ${after}.`;
}

export function NewsDetail({ slug, locale }: { slug: string; locale: Locale }) {
  const entry = entries.get(slug);
  if (!entry) notFound();
  const t = copy[locale];
  const { title, summary } = entry[locale];
  const target = newsEntryHref(entry);
  const href =
    target?.startsWith('/') && !isZhPathname(target) ? localePath(target, locale) : target;
  const saved = entry.compare ?? entry.snapshot;
  const model = saved
    ? toModel(saved.model)
    : target === getDashboardRoute('inference').path
      ? getInferenceModelBySlug(DEFAULT_INFERENCE_MODEL_SLUG)?.model
      : inferenceModelForPathname(target);
  const chartModel = href && model && isModelVisible(model) ? model : null;
  const lead = chartModel ? resultLead(entry, locale) : null;
  return (
    <NewsClickTracking
      as="main"
      {...analyticsPlacement('news_detail')}
      data-news-entry={entry.id}
      className={cn(READING_PAGE_CLASS, 'px-4 pt-1 pb-12')}
      data-testid="news-detail"
    >
      <article className="flex min-w-0 flex-col gap-4 lg:gap-6">
        <header className="flex min-w-0 flex-col">
          <div
            className="flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground max-[23rem]:pb-2"
            data-testid="news-topic"
          >
            <Link
              href={`${localePath('/news', locale)}#${entry.id}`}
              data-news-event="news_back_clicked"
              className={cn(READING_BACK_LINK_CLASS, 'min-h-11 font-medium text-brand')}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {t.back}
            </Link>
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
              <NewsLogo
                {...newsLogos(entry)}
                className="size-6 bg-transparent ring-0 [&>img]:size-5"
              />
              <span>{NEWS_TAGS[entry.tag][locale]}</span>
              <time dateTime={entry.date} className="border-l border-border pl-3 tabular-nums">
                {formatBlogDate(entry.date, locale)}
              </time>
            </div>
          </div>
          <NewsSupporters locale={locale} />
          <div
            className={cn(
              'mt-4 grid items-center gap-4 lg:mt-6',
              lead && 'lg:grid-cols-[minmax(0,1fr)_31rem] lg:gap-10',
            )}
          >
            <Heading
              as="h1"
              level="page"
              className="max-w-5xl text-2xl leading-tight text-balance wrap-anywhere sm:text-title lg:text-4xl"
            >
              {lead?.headline ?? title}
              {lead && <span className="sr-only">{title.slice(lead.headline.length)}</span>}
            </Heading>
            {lead && <NewsResultLead data={lead} locale={locale} />}
          </div>
          {!chartModel && <p className={cn(READING_TEXT_CLASS, 'mt-3 wrap-anywhere')}>{summary}</p>}
        </header>
        {href &&
          (chartModel ? (
            <NewsChart
              href={href}
              model={chartModel}
              locale={locale}
              summary={summary}
              caption={chartCaption(entry, locale)}
            />
          ) : (
            <a
              className={cn(
                buttonVariants({ size: 'lg' }),
                'min-h-11 self-start rounded-[0.625rem] shadow-none',
              )}
              href={href}
              data-news-event="news_cta_clicked"
            >
              {entry.tag === 'article'
                ? t.article
                : entry.tag === 'supporter'
                  ? t.supporters
                  : t.open}
              <ArrowUpRight aria-hidden />
            </a>
          ))}
        <NewsAbout locale={locale} />
      </article>
    </NewsClickTracking>
  );
}
