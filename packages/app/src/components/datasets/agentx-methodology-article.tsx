import { ArrowLeft } from 'lucide-react';
import Image from 'next/image';

import { ExternalLinkIcon } from '@/components/ui/external-link-icon';

import { AgentXMethodologyLink } from './agentx-methodology-link';
import { FactGrid } from './fact-grid';
import {
  ARTICLE_H2_CLASS,
  ARTICLE_H3_CLASS,
  READING_LINK_CLASS,
} from '@/components/ui/reading-layout';
import { cn } from '@/lib/shared/utils';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

import {
  AGENTX_METHODOLOGY,
  METHODOLOGY_FIGURES,
  METHODOLOGY_SOURCES,
} from '@/lib/agentx/agentx-methodology';
import type { Locale } from '@/lib/i18n/i18n';

type FigureKey = keyof typeof METHODOLOGY_FIGURES;
interface FigureCopy {
  alt: string;
  caption: string;
}

function MethodFigure({
  figure,
  copy,
  locale,
}: {
  figure: FigureKey;
  copy: FigureCopy;
  locale: Locale;
}) {
  const asset = METHODOLOGY_FIGURES[figure];
  const imageId = `methodology-image-${figure}`;
  const captionId = `methodology-caption-${figure}`;
  return (
    <AgentXMethodologyLink
      href={asset.src}
      analyticsEvent="agentx_methodology_figure_opened"
      analyticsTarget={figure}
      target="_blank"
      rel="noopener noreferrer"
      prefetch={false}
      aria-labelledby={captionId}
      aria-describedby={imageId}
      className="group my-7 block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground"
    >
      <figure
        className="overflow-hidden rounded-xl border border-border/30 bg-card transition-colors group-hover:border-border"
        data-testid={`agentx-methodology-figure-${figure}`}
      >
        <Image
          id={imageId}
          src={asset.src}
          alt={copy.alt}
          width={asset.width}
          height={asset.height}
          sizes="(max-width: 768px) 100vw, 720px"
          quality={100}
          className="h-auto w-full"
        />
        <figcaption
          id={captionId}
          className="border-t border-border/20 px-4 py-3 text-sm leading-6 text-muted-foreground"
        >
          <span className="block">{copy.caption}</span>
          <span className="mt-1 inline-block font-medium text-foreground underline decoration-border underline-offset-4 transition-colors group-hover:text-brand-fill group-hover:decoration-brand">
            {locale === 'zh' ? '查看原始分辨率图片' : 'View full-resolution image'}
            <ExternalLinkIcon aria-hidden="true" />
          </span>
        </figcaption>
      </figure>
    </AgentXMethodologyLink>
  );
}

function Paragraphs({ items }: { items: readonly string[] }) {
  return (
    <div className="space-y-4 text-base leading-reading text-foreground">
      {items.map((item) => (
        <p key={item}>{item}</p>
      ))}
    </div>
  );
}

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className={cn(ARTICLE_H2_CLASS, 'mb-4')}>
      {children}
    </h2>
  );
}

export function AgentXMethodologyArticle({ locale }: { locale: Locale }) {
  const t = AGENTX_METHODOLOGY[locale];
  const prefix = locale === 'zh' ? '/zh' : '';

  return (
    <article data-testid="agentx-methodology-article">
      <header className="border-b border-border/20 pb-8">
        <AgentXMethodologyLink
          href={`${prefix}${AGENTX_ROUTE.path}`}
          analyticsEvent="agentx_methodology_returned"
          analyticsTarget="overview"
          className="inline-flex min-h-8 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {locale === 'zh' ? '返回 AgentX' : 'Back to AgentX'}
        </AgentXMethodologyLink>
        <p className="mt-8 text-xs font-medium text-muted-foreground">{t.eyebrow}</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
          {t.title}
        </h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">{t.lead}</p>
        <FactGrid items={t.facts} />
      </header>

      <div className="py-10">
        <section aria-labelledby="collection">
          <SectionHeading id="collection">{t.collectionTitle}</SectionHeading>
          <Paragraphs items={t.collectionParagraphs} />
          <MethodFigure figure="corpus" copy={t.figures.corpus} locale={locale} />
          <MethodFigure figure="hashRatio" copy={t.figures.hashRatio} locale={locale} />
        </section>

        <section aria-labelledby="dataset" className="mt-14">
          <SectionHeading id="dataset">{t.datasetTitle}</SectionHeading>
          <Paragraphs items={t.datasetParagraphs} />
          <MethodFigure figure="traceRecord" copy={t.figures.traceRecord} locale={locale} />
          <MethodFigure
            figure="requestDistributions"
            copy={t.figures.requestDistributions}
            locale={locale}
          />
          <MethodFigure
            figure="requestDistributions256k"
            copy={t.figures.requestDistributions256k}
            locale={locale}
          />
          <MethodFigure
            figure="subagentDistributions"
            copy={t.figures.subagentDistributions}
            locale={locale}
          />
          <MethodFigure
            figure="subagentDistributions256k"
            copy={t.figures.subagentDistributions256k}
            locale={locale}
          />
        </section>

        <section aria-labelledby="replay" className="mt-14">
          <SectionHeading id="replay">{t.replayTitle}</SectionHeading>
          <Paragraphs items={t.replayParagraphs} />
          <MethodFigure figure="replayLinear" copy={t.figures.replayLinear} locale={locale} />
          <MethodFigure figure="replaySingle" copy={t.figures.replaySingle} locale={locale} />
          <MethodFigure figure="replayJoined" copy={t.figures.replayJoined} locale={locale} />
          <MethodFigure figure="replayTwo" copy={t.figures.replayTwo} locale={locale} />
          <MethodFigure figure="replayFlatspawn" copy={t.figures.replayFlatspawn} locale={locale} />
          <MethodFigure figure="replaySidecars" copy={t.figures.replaySidecars} locale={locale} />
          <MethodFigure figure="replayMulti" copy={t.figures.replayMulti} locale={locale} />
        </section>

        <section aria-labelledby="measurement" className="mt-14">
          <SectionHeading id="measurement">{t.measurementTitle}</SectionHeading>
          <Paragraphs items={t.measurementParagraphs} />
          <MethodFigure figure="queueDepth" copy={t.figures.queueDepth} locale={locale} />
          <MethodFigure figure="pareto" copy={t.figures.pareto} locale={locale} />
        </section>

        <section aria-labelledby="warmup" className="mt-14">
          <SectionHeading id="warmup">{t.warmupTitle}</SectionHeading>
          <Paragraphs items={t.warmupParagraphs} />
          <MethodFigure figure="warmup" copy={t.figures.warmup} locale={locale} />
          <div className="grid gap-6 lg:grid-cols-2">
            <MethodFigure figure="warmupCache" copy={t.figures.warmupCache} locale={locale} />
            <MethodFigure figure="profilingCache" copy={t.figures.profilingCache} locale={locale} />
          </div>
        </section>

        <section aria-labelledby="acceptance" className="mt-14">
          <SectionHeading id="acceptance">{t.acceptanceTitle}</SectionHeading>
          <Paragraphs items={t.acceptanceParagraphs} />
          <MethodFigure
            figure="acceptanceControls"
            copy={t.figures.acceptanceControls}
            locale={locale}
          />
          <div className="mx-auto max-w-xl">
            <MethodFigure figure="goldenAl" copy={t.figures.goldenAl} locale={locale} />
          </div>
        </section>

        <section aria-labelledby="dram" className="mt-14">
          <SectionHeading id="dram">{t.dramTitle}</SectionHeading>
          <Paragraphs items={t.dramParagraphs} />
        </section>

        <section aria-labelledby="scope" className="mt-14 border-t border-border/20 pt-10">
          <SectionHeading id="scope">{t.limitsTitle}</SectionHeading>
          <p className="text-base leading-reading text-foreground">{t.limits}</p>
          <h3 className={cn(ARTICLE_H3_CLASS, 'mt-8')}>{t.sourcesTitle}</h3>
          <ul className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {t.sources.map((source) => (
              <li key={source.target}>
                <AgentXMethodologyLink
                  href={METHODOLOGY_SOURCES[source.target]}
                  analyticsEvent="agentx_methodology_source_opened"
                  analyticsTarget={source.target}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(READING_LINK_CLASS, 'text-sm leading-6 text-brand-fill')}
                >
                  {source.label}
                  <ExternalLinkIcon aria-hidden="true" />
                </AgentXMethodologyLink>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </article>
  );
}
