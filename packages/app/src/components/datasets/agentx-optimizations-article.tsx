import { ArrowLeft, ArrowRight } from 'lucide-react';
import Image from 'next/image';
import { useId } from 'react';

import {
  OPTIMIZATION_FIGURES,
  prLabel,
  prUrl,
  type OptimizationFramework,
  type OptimizationSection,
  type OptimizationsOverview,
} from '@/lib/agentx/agentx-optimizations';
import {
  getLocalizedFrameworks,
  getOptimizationsOverview,
} from '@/lib/agentx/agentx-optimizations-zh';
import type { Locale } from '@/lib/i18n/i18n';

import { ExternalLinkIcon } from '@/components/ui/external-link-icon';

import { AgentXOptimizationsLink } from './agentx-optimizations-link';
import { AgentXGuide } from './agentx-guide';
import { ARTICLE_H2_CLASS, READING_LINK_CLASS } from '@/components/ui/reading-layout';
import { cn } from '@/lib/shared/utils';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

function localePrefix(locale: Locale): string {
  return locale === 'zh' ? '/zh' : '';
}

function RichText({ text }: { text: string }) {
  return text.split(/\*\*(?<bold>.+?)\*\*/u).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-semibold text-foreground">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

function SectionFigure({
  figure,
  ui,
}: {
  figure: NonNullable<OptimizationSection['figure']>;
  ui: OptimizationsOverview['ui'];
}) {
  const asset = OPTIMIZATION_FIGURES[figure.key];
  const captionId = useId();
  const imageId = useId();
  return (
    <AgentXOptimizationsLink
      href={asset.src}
      analyticsEvent="agentx_optimizations_figure_opened"
      analyticsTarget={figure.key}
      target="_blank"
      rel="noopener noreferrer"
      prefetch={false}
      aria-labelledby={captionId}
      aria-describedby={imageId}
      className="group my-7 block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
    >
      <figure
        className="overflow-hidden rounded-xl border border-border/30 bg-card transition-colors group-hover:border-border"
        data-testid={`agentx-optimizations-figure-${figure.key}`}
      >
        <Image
          id={imageId}
          src={asset.src}
          alt={figure.alt}
          width={asset.width}
          height={asset.height}
          sizes="(max-width: 768px) 100vw, 720px"
          quality={100}
          className="h-auto w-full bg-white"
        />
        <figcaption
          id={captionId}
          className="border-t border-border/20 px-4 py-3 text-sm leading-6 text-muted-foreground"
        >
          <span className="block">{figure.caption}</span>
          {!figure.hideFullResolutionCta && (
            <span className="mt-1 inline-block font-medium text-foreground underline decoration-border underline-offset-4 transition-colors group-hover:text-brand-fill group-hover:decoration-brand">
              {ui.figureCta}
              <ExternalLinkIcon aria-hidden="true" />
            </span>
          )}
        </figcaption>
      </figure>
    </AgentXOptimizationsLink>
  );
}

function SectionBlock({
  section,
  ui,
  className,
}: {
  section: OptimizationSection;
  ui: OptimizationsOverview['ui'];
  className?: string;
}) {
  return (
    <section
      aria-labelledby={section.id}
      className={className}
      data-testid={`agentx-optimizations-section-${section.id}`}
    >
      <h2 id={section.id} className={cn(ARTICLE_H2_CLASS, 'mb-4')}>
        {section.heading}
      </h2>
      <div className="space-y-4 text-base leading-reading text-foreground">
        {section.paragraphs.map((paragraph) => (
          <p key={paragraph}>
            <RichText text={paragraph} />
          </p>
        ))}
      </div>
      {section.figure && <SectionFigure figure={section.figure} ui={ui} />}
      {section.prs && section.prs.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium text-muted-foreground">{ui.prsLabel}</p>
          <ul className="mt-1 flex flex-wrap gap-x-5">
            {section.prs.map((pr) => (
              <li key={prUrl(pr)}>
                <AgentXOptimizationsLink
                  href={prUrl(pr)}
                  analyticsEvent="agentx_optimizations_pr_opened"
                  analyticsTarget={`${pr.repo}#${pr.number}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  prefetch={false}
                  data-testid="agentx-optimizations-pr"
                  className="inline-flex min-h-11 items-center gap-1 font-mono text-sm text-brand hover:underline"
                >
                  {prLabel(pr)}
                  <ExternalLinkIcon aria-hidden="true" className="ml-0" />
                </AgentXOptimizationsLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      {section.links && section.links.length > 0 && (
        <div className="mt-5">
          <p className="text-xs font-medium text-muted-foreground">{ui.referencesLabel}</p>
          <ul className="mt-2 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {section.links.map((link) => (
              <li key={link.href}>
                <AgentXOptimizationsLink
                  href={link.href}
                  analyticsEvent="agentx_optimizations_reference_opened"
                  analyticsTarget={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  prefetch={false}
                  className={cn(READING_LINK_CLASS, 'text-sm leading-6 text-brand-fill')}
                >
                  {link.label}
                  <ExternalLinkIcon aria-hidden="true" />
                </AgentXOptimizationsLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function FrameworkRow({
  framework,
  overview,
  locale,
}: {
  framework: OptimizationFramework;
  overview: OptimizationsOverview;
  locale: Locale;
}) {
  const [result] = framework.highlights;
  return (
    <AgentXOptimizationsLink
      href={`${localePrefix(locale)}${AGENTX_ROUTE.path}/optimizations/${framework.slug}`}
      analyticsEvent="agentx_optimizations_framework_opened"
      analyticsTarget={framework.slug}
      data-testid="agentx-optimizations-card"
      data-framework={framework.slug}
      className="group grid gap-x-6 gap-y-2 py-4 hover:bg-muted/50 sm:grid-cols-[minmax(0,1fr)_13rem]"
    >
      <div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="inline-flex items-center gap-1 text-lg font-semibold text-brand group-hover:underline">
            {framework.name}
            <ArrowRight className="size-4" aria-hidden="true" />
          </h3>
          <span className="text-xs text-muted-foreground">
            {overview.layerLabels[framework.layer]}
          </span>
        </div>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">{framework.summary}</p>
      </div>
      {result && (
        <p className="text-sm leading-5 text-muted-foreground">
          <span className="mr-2 text-xl font-semibold tracking-heading tabular-nums text-foreground sm:mb-1 sm:block">
            {result.value}
          </span>
          {result.label}
        </p>
      )}
    </AgentXOptimizationsLink>
  );
}

export function AgentXOptimizationsIndex({ locale }: { locale: Locale }) {
  const overview = getOptimizationsOverview(locale);
  const frameworks = getLocalizedFrameworks(locale);
  const [ecosystem, ...rest] = overview.sections;

  return (
    <AgentXGuide
      data-testid="agentx-optimizations-index"
      locale={locale}
      title={overview.title}
      lead={overview.lead}
      facts={overview.highlights}
      back={
        <AgentXOptimizationsLink
          href={`${localePrefix(locale)}${AGENTX_ROUTE.path}`}
          analyticsEvent="agentx_optimizations_returned"
          analyticsTarget="overview"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {overview.ui.backToAgentX}
        </AgentXOptimizationsLink>
      }
      sections={[{ id: 'projects', heading: overview.frameworksTitle }, ...overview.sections]}
    >
      <section aria-labelledby="projects">
        <h2 id="projects" className={cn(ARTICLE_H2_CLASS, 'mb-3')}>
          {overview.frameworksTitle}
        </h2>
        <p className="text-base leading-reading text-foreground">{overview.frameworksIntro}</p>
        <div className="mt-4 divide-y divide-border border-y border-border">
          {frameworks.map((framework) => (
            <FrameworkRow
              key={framework.slug}
              framework={framework}
              overview={overview}
              locale={locale}
            />
          ))}
        </div>
      </section>
      <div className="mt-8 space-y-4 text-base leading-reading text-foreground">
        {overview.intro.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      {ecosystem && <SectionBlock section={ecosystem} ui={overview.ui} className="mt-14" />}
      {rest.map((section) => (
        <SectionBlock
          key={section.id}
          section={section}
          ui={overview.ui}
          className="mt-14 border-t border-border/20 pt-10"
        />
      ))}
    </AgentXGuide>
  );
}

export function AgentXOptimizationsArticle({ slug, locale }: { slug: string; locale: Locale }) {
  const overview = getOptimizationsOverview(locale);
  const frameworks = getLocalizedFrameworks(locale);
  const framework = frameworks.find((entry) => entry.slug === slug);
  if (!framework) return null;
  const others = frameworks.filter((entry) => entry.slug !== slug);

  return (
    <AgentXGuide
      data-testid="agentx-optimizations-article"
      data-framework={framework.slug}
      locale={locale}
      title={framework.name}
      meta={overview.layerLabels[framework.layer]}
      lead={framework.lead}
      facts={framework.highlights}
      back={
        <AgentXOptimizationsLink
          href={`${localePrefix(locale)}${AGENTX_ROUTE.path}/optimizations`}
          analyticsEvent="agentx_optimizations_returned"
          analyticsTarget="index"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {overview.ui.backToOverview}
        </AgentXOptimizationsLink>
      }
      sections={[...framework.sections, { id: 'other-projects', heading: overview.ui.allProjects }]}
    >
      {framework.sections.map((section, index) => (
        <SectionBlock
          key={section.id}
          section={section}
          ui={overview.ui}
          className={index === 0 ? undefined : 'mt-14'}
        />
      ))}

      <section aria-labelledby="other-projects" className="mt-14 border-t border-border/20 pt-10">
        <h2 id="other-projects" className={ARTICLE_H2_CLASS}>
          {overview.ui.allProjects}
        </h2>
        <div className="mt-4 divide-y divide-border border-y border-border">
          {others.map((entry) => (
            <FrameworkRow key={entry.slug} framework={entry} overview={overview} locale={locale} />
          ))}
        </div>
      </section>
    </AgentXGuide>
  );
}
