import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';
import { CopyableCodeBlock } from '@/components/ui/copyable-code-block';
import { IntentPrefetchLink } from '@/components/ui/intent-prefetch-link';
import {
  ARTICLE_H2_CLASS,
  ARTICLE_H3_CLASS,
  READING_SECTION_CLASS,
  READING_TEXT_CLASS,
} from '@/components/ui/reading-layout';
import {
  AGENTX_COMMANDS,
  AGENTX_GOLDEN_AL,
  AGENTX_GOLDEN_AL_URL,
  AGENTX_HARNESS_URL,
  AGENTX_HARNESS_VERSION,
  AGENTX_QUICKSTART,
  AGENTX_ROUTING,
} from '@/lib/agentx/quickstart';
import { localePath, type Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import { AgentXGuide } from './agentx-guide';
import { AgentXMethodologyLink } from './agentx-methodology-link';
import { AGENTX_ROUTE } from '@/lib/routing/dashboard-routes';

export function AgentXQuickstartCallout({ locale, wide }: { locale: Locale; wide?: boolean }) {
  const t = AGENTX_QUICKSTART[locale];
  return (
    <section
      id="benchmark-your-chips"
      aria-labelledby="benchmark-your-chips-title"
      data-testid="agentx-quickstart-callout"
      className="min-w-0 scroll-mt-24 space-y-4"
    >
      <h2 id="benchmark-your-chips-title" className={ARTICLE_H3_CLASS}>
        {t.title}
      </h2>
      <p className={READING_TEXT_CLASS}>{t.summary}</p>
      <CopyableCodeBlock locale={locale} label={t.run} className={wide ? 'max-w-none' : undefined}>
        {AGENTX_COMMANDS}
      </CopyableCodeBlock>
      <AgentXMethodologyLink
        href={localePath(`${AGENTX_ROUTE.path}/quickstart`, locale)}
        analyticsEvent="agentx_quickstart_opened"
        analyticsTarget="quickstart-callout"
        className={
          wide
            ? 'inline-flex min-h-11 items-center gap-1 text-sm font-medium text-brand hover:underline'
            : buttonVariants({ variant: 'outline' })
        }
      >
        {t.guide}
        <ArrowRight className="size-4" aria-hidden="true" />
      </AgentXMethodologyLink>
    </section>
  );
}

export function AgentXQuickstartArticle({ locale }: { locale: Locale }) {
  const t = AGENTX_QUICKSTART[locale];
  return (
    <AgentXGuide
      data-testid="agentx-quickstart-article"
      locale={locale}
      title={t.title}
      lead={t.description}
      meta={`agentx-harness · ${AGENTX_HARNESS_VERSION}`}
      back={
        <IntentPrefetchLink
          href={localePath(AGENTX_ROUTE.path, locale)}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {t.back}
        </IntentPrefetchLink>
      }
      sections={[
        { id: 'run', heading: t.run },
        { id: 'routing', heading: t.routing },
        { id: 'golden-al', heading: t.goldenAl },
      ]}
    >
      <div className="space-y-10">
        <section id="run" className="scroll-mt-24 space-y-3">
          <h2 className={ARTICLE_H2_CLASS}>{t.run}</h2>
          <p className={READING_TEXT_CLASS}>{t.runHelp}</p>
          <CopyableCodeBlock locale={locale} label={t.run}>
            {AGENTX_COMMANDS}
          </CopyableCodeBlock>
          <p className={READING_TEXT_CLASS}>
            {t.modelNote} {t.trust}
          </p>
        </section>
        <section id="routing" className="scroll-mt-24 space-y-3">
          <h2 className={ARTICLE_H2_CLASS}>{t.routing}</h2>
          <p className={READING_TEXT_CLASS}>{t.routingHelp}</p>
          <CopyableCodeBlock locale={locale} label={t.routing}>
            {AGENTX_ROUTING}
          </CopyableCodeBlock>
        </section>
        <section id="golden-al" className="scroll-mt-24 space-y-3">
          <h2 className={ARTICLE_H2_CLASS}>{t.goldenAl}</h2>
          <p className={READING_TEXT_CLASS}>{t.goldenAlHelp}</p>
          <CopyableCodeBlock locale={locale} label={t.goldenAl}>
            {AGENTX_GOLDEN_AL}
          </CopyableCodeBlock>
          <p className={READING_TEXT_CLASS}>{t.goldenAlNote}</p>
          <Link
            href={AGENTX_GOLDEN_AL_URL}
            className="inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline"
          >
            {t.goldenAlLink}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </section>
        <footer className={cn(READING_SECTION_CLASS, 'space-y-3')}>
          <p className={READING_TEXT_CLASS}>{t.resultsHelp}</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <IntentPrefetchLink
              href={localePath(`${AGENTX_ROUTE.path}/methodology`, locale)}
              className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
            >
              {t.methodology}
              <ArrowRight aria-hidden="true" className="size-4" />
            </IntentPrefetchLink>
            <Link
              href={AGENTX_HARNESS_URL}
              className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
            >
              {t.repository}
              <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </footer>
      </div>
    </AgentXGuide>
  );
}
