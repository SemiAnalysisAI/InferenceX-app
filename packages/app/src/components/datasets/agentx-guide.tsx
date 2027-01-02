import type { ReactNode } from 'react';

import { Heading } from '@/components/ui/heading';
import type { Locale } from '@/lib/i18n/i18n';

import { AgentXGuideContents } from './agentx-guide-contents';
import { FactGrid } from './fact-grid';

export function AgentXGuide({
  locale,
  back,
  meta,
  title,
  lead,
  facts,
  action,
  sections,
  children,
  ...attributes
}: {
  locale: Locale;
  back: ReactNode;
  meta?: ReactNode;
  title: string;
  lead: string;
  facts?: readonly { value: string; label: string }[];
  action?: ReactNode;
  sections: readonly { id: string; heading: string }[];
  children: ReactNode;
  'data-testid': string;
  'data-framework'?: string;
}) {
  return (
    <article
      {...attributes}
      className="mx-auto grid max-w-measure min-w-0 grid-cols-1 gap-x-10 wrap-anywhere lg:max-w-none lg:grid-cols-[minmax(0,var(--container-measure))_minmax(0,18rem)] lg:justify-between"
    >
      <header className="min-w-0 border-b border-border pb-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3">
          {back}
          {meta && <p className="text-xs text-muted-foreground">{meta}</p>}
        </div>
        <Heading as="h1" level="page" className="text-title text-balance">
          {title}
        </Heading>
        <p className="mt-3 text-base leading-reading text-muted-foreground">{lead}</p>
        {facts && <FactGrid items={facts} />}
        {action}
      </header>
      <AgentXGuideContents
        locale={locale}
        sections={sections.map(({ id, heading }) => ({ id, heading }))}
      />
      <div className="min-w-0 pt-6 pb-10 lg:col-start-1">{children}</div>
    </article>
  );
}
