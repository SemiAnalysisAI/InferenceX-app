import { ArrowRight } from 'lucide-react';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';

import { KatexStyles } from '@/components/blog/katex-styles';
import { JsonLd } from '@/components/seo/json-ld';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { compileBlogMdx } from '@/lib/blog/blog-mdx';
import { comparisonScenarioForModel } from '@/lib/compare/compare-agentx';
import type { Locale } from '@/lib/i18n/i18n';
import type { ModelPage } from '@/lib/catalog/model-pages';
import { modelHasResults } from '@/lib/catalog/model-page-metadata';
import { SITE_NAME, SITE_URL } from '@semianalysisai/inferencex-constants';

import EmbeddedModelDashboard from './EmbeddedModelDashboard';
import ModelArchitectureInline from './ModelArchitectureInline';
import ModelDeveloperLogo from './ModelDeveloperLogo';
import {
  MODEL_PAGE_COPY,
  modelDashboardHref,
  modelEnglishArticleHref,
  modelIndexHref,
  modelInferenceHref,
} from './model-page-copy';
import { getDashboardRoute } from '@/lib/routing/dashboard-routes';

export default async function ModelDetailContent({
  slug,
  page,
  locale,
}: {
  slug: string;
  page: ModelPage;
  locale: Locale;
}) {
  const { meta, entry, raw } = page;
  const { content, hasMath } = await compileBlogMdx(raw, locale);
  const scenario = comparisonScenarioForModel(entry);
  const dashboardQuery = new URLSearchParams({
    g_model: entry.displayName,
    i_seq: scenario.sequence,
    i_optimal: '1',
  });
  const t = MODEL_PAGE_COPY[locale];
  const inferenceHref = modelInferenceHref(slug, locale);
  const hasResults = await modelHasResults(slug, entry.displayName);
  const localePrefix = locale === 'zh' ? '/zh' : '';
  const pageUrl = `${SITE_URL}${localePrefix}/model/${slug}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: hasResults ? t.detailTitle(meta.title) : t.detailTitleNoResults(meta.title),
    description: meta.description,
    url: pageUrl,
    inLanguage: locale === 'zh' ? 'zh-CN' : 'en',
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: SITE_NAME, item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: t.indexTitle,
        item: `${SITE_URL}${modelIndexHref(locale)}`,
      },
      { '@type': 'ListItem', position: 3, name: meta.title, item: pageUrl },
    ],
  };

  return (
    <main className="relative" data-testid="model-detail-page">
      <JsonLd data={jsonLd} />
      <JsonLd data={breadcrumbJsonLd} />
      <div className="container mx-auto px-4 lg:px-8 flex flex-col gap-4">
        <Card>
          <header>
            <p className="mb-2 text-sm text-muted-foreground">
              <IntentPrefetchLink
                href={`${localePrefix}${getDashboardRoute('inference').path}`}
                className="hover:text-foreground transition-colors"
              >
                {t.inferenceDashboard}
              </IntentPrefetchLink>{' '}
              /{' '}
              <IntentPrefetchLink
                href={modelIndexHref(locale)}
                className="hover:text-foreground transition-colors"
              >
                {t.modelBreadcrumb}
              </IntentPrefetchLink>
            </p>
            <div className="flex items-center gap-3">
              <ModelDeveloperLogo
                developer={meta.developer}
                locale={locale}
                className="size-8 lg:size-10"
              />
              <Heading as="h1" level="page" className="text-balance">
                {meta.title}
              </Heading>
            </div>
            <p className="mt-3 max-w-3xl text-base text-muted-foreground">{meta.description}</p>
            {inferenceHref && (
              <Button
                asChild
                variant="outline"
                className="mt-4 h-auto min-h-11 whitespace-normal py-2 text-left md:min-h-9"
              >
                <IntentPrefetchLink href={inferenceHref} data-testid="model-inference-link">
                  {t.inferenceBenchmarksLink(meta.title)}
                  <ArrowRight aria-hidden="true" />
                </IntentPrefetchLink>
              </Button>
            )}
            {!hasResults && (
              <p className="mt-3 text-sm text-muted-foreground" data-testid="model-no-results">
                {t.noResults}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span>{meta.developer}</span>
              <span>&middot;</span>
              <span>
                {t.released} {meta.releaseDate}
              </span>
            </div>
          </header>
          <div className="mt-8 overflow-x-auto" data-testid="model-architecture-diagram">
            <ModelArchitectureInline displayName={entry.displayName} />
          </div>
          <div className="mt-8 border-t border-border/30 pt-8">
            {locale === 'zh' && page.contentLocale !== 'zh' && (
              <aside
                role="note"
                data-testid="model-english-article-notice"
                className="mb-6 rounded-lg bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
              >
                <p>{t.englishArticleNotice}</p>
                <IntentPrefetchLink
                  href={modelEnglishArticleHref(slug)}
                  className="mt-2 inline-flex font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {t.englishArticleLink}
                </IntentPrefetchLink>
              </aside>
            )}
            {hasMath && <KatexStyles />}
            <article
              data-testid="model-page-article"
              lang={locale === 'zh' ? (page.contentLocale ?? 'en') : undefined}
              className="prose prose-neutral dark:prose-invert max-w-4xl blog-prose"
            >
              {content}
            </article>
          </div>
        </Card>
        {hasResults && (
          <Card data-testid="model-page-dashboard">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="mb-1 text-lg font-semibold">
                  {t.dashboardHeading(meta.title, scenario.label)}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t.dashboardDescription(entry.label, scenario.label)}
                </p>
              </div>
              <IntentPrefetchLink
                href={modelDashboardHref(dashboardQuery.toString(), locale)}
                className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-foreground underline-offset-4 hover:underline"
              >
                {t.openDashboard}
                <ArrowRight aria-hidden="true" className="size-4" />
              </IntentPrefetchLink>
            </div>
            <EmbeddedModelDashboard displayName={entry.displayName} sequence={scenario.sequence} />
          </Card>
        )}
      </div>
    </main>
  );
}
