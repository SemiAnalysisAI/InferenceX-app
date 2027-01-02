import type { FaqItem } from './faq-shared';
import { ARTICLE_H2_CLASS, READING_LINK_CLASS } from '@/components/ui/reading-layout';
import { cn } from '@/lib/shared/utils';

import { FaqQuestionLink } from './faq-question-link';

export { GENERATED_FAQ_DATA, type FaqLink, type FaqItem } from './faq-shared';

export function buildFaqJsonLd(items: readonly FaqItem[], inLanguage?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    ...(inLanguage && { inLanguage }),
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: [item.answer, item.link?.text, ...(item.list ?? [])].filter(Boolean).join(' '),
      },
    })),
  };
}

export function FaqList({ title, items }: { title: string; items: readonly FaqItem[] }) {
  return (
    <section
      id="faq"
      aria-labelledby="faq-title"
      className="scroll-mt-24 border-t border-border pt-6 md:pt-8"
    >
      <h2 id="faq-title" className={cn(ARTICLE_H2_CLASS, 'mb-4')}>
        {title}
      </h2>
      <dl className="divide-y divide-border">
        {items.map((item) => (
          <div
            id={item.id}
            key={item.id}
            className="flex scroll-mt-24 flex-col gap-1 py-4 first:pt-0 last:pb-0 target:[&_dt]:text-brand-fill md:gap-2 md:py-5"
          >
            <dt className="min-w-0 leading-snug font-semibold">
              <FaqQuestionLink id={item.id} question={item.question} />
            </dt>
            <dd className="min-w-0 leading-reading text-foreground">
              {item.answer && (
                <p>
                  {item.answer}
                  {item.link && (
                    <>
                      {' '}
                      <a
                        href={item.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={READING_LINK_CLASS}
                      >
                        {item.link.text}
                      </a>
                    </>
                  )}
                </p>
              )}
              {item.list && (
                <ul
                  className={cn(
                    'mt-3 ml-5 list-disc space-y-2 marker:text-muted-foreground first:mt-0',
                    item.id === 'faq-models' && 'sm:columns-2 sm:gap-8 [&_li]:break-inside-avoid',
                  )}
                >
                  {item.list.map((listItem) => (
                    <li key={listItem}>{listItem}</li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
