import Link from 'next/link';

import { CopyableCodeBlock } from '@/components/ui/copyable-code-block';
import {
  ARTICLE_H2_CLASS,
  ARTICLE_H3_CLASS,
  READING_LINK_CLASS,
  READING_TEXT_CLASS,
} from '@/components/ui/reading-layout';
import { AgentXQuickstartCallout } from '@/components/datasets/agentx-quickstart';
import { AGENTX_FAQ, agentXFaqLinks } from '@/lib/agentx/agentx-faq';
import type { Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

export function AgentXFaq({ locale }: { locale: Locale }) {
  const content = AGENTX_FAQ[locale];

  return (
    <section
      id="agentx"
      aria-labelledby="agentx-title"
      className="scroll-mt-24 border-t border-border pt-6 md:pt-8"
    >
      <h2 id="agentx-title" className={ARTICLE_H2_CLASS}>
        {content.title}
      </h2>
      <div className="mt-4 flex flex-col gap-4">
        {content.intro.map((paragraph) => (
          <p key={paragraph} className={READING_TEXT_CLASS}>
            {paragraph}
          </p>
        ))}
      </div>

      <div className="mt-7 md:mt-10">
        <AgentXQuickstartCallout locale={locale} />
      </div>

      {content.sections.map((section) => (
        <div
          key={section.title}
          data-testid="agentx-faq-section"
          className="mt-7 space-y-3 md:mt-10 md:space-y-4"
        >
          <h3 className={ARTICLE_H3_CLASS}>{section.title}</h3>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} className={READING_TEXT_CLASS}>
              {paragraph}
            </p>
          ))}
          {section.bullets && (
            <ul className={cn(READING_TEXT_CLASS, 'ml-5 list-disc space-y-2')}>
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          )}
          {section.code && (
            <CopyableCodeBlock locale={locale} label={section.title}>
              {section.code}
            </CopyableCodeBlock>
          )}
        </div>
      ))}

      <div className="mt-7 space-y-3 md:mt-10 md:space-y-4">
        <h3 className={ARTICLE_H3_CLASS}>{content.creditsTitle}</h3>
        <div className={cn(READING_TEXT_CLASS, 'space-y-4')}>
          <p>{content.adapted}</p>
          <p>{content.authority}</p>
          <ul className="ml-5 list-disc space-y-2">
            {agentXFaqLinks(locale).map(({ href, label }) => (
              <li key={href}>
                <Link
                  className={READING_LINK_CLASS}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <p>{content.thanks}</p>
        </div>
      </div>
    </section>
  );
}
