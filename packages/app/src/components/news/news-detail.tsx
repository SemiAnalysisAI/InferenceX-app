import { GITHUB_OWNER, GITHUB_REPO, SITE_NAME } from '@semianalysisai/inferencex-constants';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { buttonVariants } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import {
  ARTICLE_H2_CLASS,
  READING_BACK_LINK_CLASS,
  READING_DEK_CLASS,
  READING_LINK_CLASS,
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
import {
  getDashboardRoute,
  AGENTX_ROUTE,
  DEFAULT_INFERENCE_MODEL_SLUG,
} from '@/lib/routing/dashboard-routes';
import {
  getInferenceModelBySlug,
  inferenceModelForPathname,
} from '@/lib/routing/inference-model-slug';
import { socialMetadata } from '@/lib/seo/social-metadata';
import { cn } from '@/lib/shared/utils';
import { NewsChart } from './news-chart-lazy';
import { NewsClickTracking } from './news-click-tracking';
import { NewsLogo } from './news-logo';
import { NewsSupporters } from './news-supporters';

export interface NewsPageProps {
  params: Promise<{ slug: string }>;
}
const entries = new Map(getAllNews().map((entry) => [entry.id, entry]));
const copy = {
  en: {
    back: 'All news',
    intro:
      'InferenceX is an open-source benchmark from SemiAnalysis. It compares the speed and cost of running AI models on different chips.',
    open: 'View original',
    article: 'Read the article',
    supporters: 'See the endorsement',
    method: 'How we test',
    body: 'We run the same workload on different systems and record how response time and throughput change as more requests arrive.',
    methodology: 'AgentX methodology',
    github: 'Benchmark code on GitHub',
  },
  zh: {
    back: '全部动态',
    intro:
      'InferenceX 是 SemiAnalysis 开源的推理基准测试平台，用于比较不同芯片运行 AI 模型的速度和成本。',
    open: '查看原文',
    article: '阅读文章',
    supporters: '查看支持者寄语',
    method: '测试方法',
    body: '我们在不同系统上运行相同的工作负载，逐步增加并发请求数，记录响应时间和吞吐量的变化。',
    methodology: 'AgentX 测试方法',
    github: '在 GitHub 上查看基准测试代码',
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
  return (
    <NewsClickTracking
      as="main"
      {...analyticsPlacement('news_detail')}
      data-news-entry={entry.id}
      className={cn(READING_PAGE_CLASS, 'pt-3 pb-12')}
      data-testid="news-detail"
    >
      <article className="flex min-w-0 flex-col gap-3">
        <header className="flex flex-col gap-2">
          <div
            className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground"
            data-testid="news-topic"
          >
            <Link
              href={`${localePath('/news', locale)}#${entry.id}`}
              data-news-event="news_back_clicked"
              className={READING_BACK_LINK_CLASS}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {t.back}
            </Link>
            <span className="h-4 border-l" aria-hidden />
            <NewsLogo {...newsLogos(entry)} className="size-7 [&>img]:size-5" />
            <span className="font-medium text-foreground">{NEWS_TAGS[entry.tag][locale]}</span>
            <time dateTime={entry.date}>{formatBlogDate(entry.date, locale)}</time>
          </div>
          <NewsSupporters locale={locale} />
          <Heading as="h1" level="title" className="text-balance">
            {title}
          </Heading>
          {!chartModel && <p className={READING_DEK_CLASS}>{summary}</p>}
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
              className={cn(buttonVariants({ variant: 'brand', size: 'lg' }), 'self-start')}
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
        <section className="max-w-measure space-y-4 sm:pt-2">
          <h2 className={ARTICLE_H2_CLASS}>{t.method}</h2>
          <p className={READING_TEXT_CLASS}>{t.intro}</p>
          <p className={READING_TEXT_CLASS}>{t.body}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link
              href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
              data-news-event="news_methodology_clicked"
              className={READING_LINK_CLASS}
            >
              {t.methodology}
            </Link>
            <a
              href={`https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`}
              className={READING_LINK_CLASS}
            >
              {t.github}
            </a>
          </div>
        </section>
      </article>
    </NewsClickTracking>
  );
}
