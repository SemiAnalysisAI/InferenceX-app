import { ExternalLinkIcon } from '@/components/ui/external-link-icon';
import { Heading } from '@/components/ui/heading';
import { READING_PAGE_CLASS } from '@/components/ui/reading-layout';
import { localeTag, type Locale } from '@/lib/i18n/i18n';
import { cn } from '@/lib/shared/utils';

import { EngravedQuote } from './engraved-quote';
import { CompanyLogo } from './quote-utils';
import { QUOTES, orgAnchorId, type Quote } from './quotes-data';
import { SUPPORTER_GROUPS } from './supporter-groups';
import { SupporterIndexLink, SupporterLogoWall } from './supporter-logo-wall';

const STRINGS = {
  en: {
    heading: <>InferenceX&trade; supporters</>,
    organizations: 'Browse organizations',
    index: 'Organizations',
    more: 'More quotes',
    remaining: (count: number) => `${count} more quotes`,
    intro:
      'InferenceX™ initiative is supported by many major buyers of compute and prominent members of the ML community including those from MiniMax, Moonshot Kimi, Alibaba Qwen, OpenAI, Microsoft, vLLM, PyTorch Foundation, Oracle and more.',
  },
  zh: {
    heading: <>业界与社区对 InferenceX&trade; 的评价</>,
    organizations: '按机构浏览',
    index: '按机构浏览',
    more: '更多评价',
    remaining: (count: number) => `另有 ${count} 条评价`,
    intro:
      'InferenceX™ 获得了众多大型算力采购方和 ML 社区知名人士的认可。以下评价来自 MiniMax、Moonshot Kimi、Alibaba Qwen、OpenAI、Microsoft、vLLM、PyTorch Foundation 和 Oracle 等机构的相关人士。',
  },
} as const;

const firstQuoteIndexForOrg: Record<string, number> = {};
QUOTES.forEach((q, i) => {
  if (!(q.org in firstQuoteIndexForOrg)) firstQuoteIndexForOrg[q.org] = i;
});

// Give the sentence about the benchmark its own measure without repeating or
// editing the speaker's words. Preserve the surrounding punctuation and space.
function featuredText(text: string, locale: Locale) {
  const subject = text.indexOf('InferenceX');
  if (subject === -1) return text;
  const period = locale === 'zh' ? '。' : '.';
  const start = text.lastIndexOf(period, subject) + 1;
  const end = text.indexOf(period, subject);
  if (end === -1) return text;
  return (
    <>
      {text.slice(0, start)}
      <strong className="my-3 block text-xl leading-snug font-medium text-pretty text-foreground md:my-4 md:text-2xl md:leading-snug lg:text-title lg:leading-snug">
        {text.slice(start, end + 1)}
      </strong>
      {text.slice(end + 1)}
    </>
  );
}

function SupporterQuote({ quote, index, locale }: { quote: Quote; index: number; locale: Locale }) {
  const { org, logo, name, link } = quote;
  const text = locale === 'zh' ? (quote.textZh ?? quote.text) : quote.text;
  const title = locale === 'zh' ? (quote.titleZh ?? quote.title) : quote.title;
  const authorId = `supporter-author-${index}`;
  const featured = index === 0;
  return (
    <article
      id={firstQuoteIndexForOrg[org] === index ? orgAnchorId(org) : undefined}
      tabIndex={-1}
      aria-labelledby={authorId}
      className={cn(
        'grid min-w-0 scroll-mt-20 gap-4 wrap-anywhere lg:grid-cols-[minmax(12rem,16rem)_minmax(0,var(--container-measure))] lg:justify-between lg:gap-x-10',
        featured
          ? '-mx-5 grid-cols-[auto_minmax(0,1fr)] items-center gap-y-3 border-y border-border bg-muted/65 px-5 py-4 sm:-mx-6 sm:px-6 sm:py-8 lg:-mx-8 lg:content-center lg:gap-y-4 lg:px-8 lg:py-9'
          : 'scroll-mt-32 items-start border-t border-border py-6 md:py-8',
      )}
    >
      {featured && <EngravedQuote />}
      <footer
        className={cn(
          'flex min-w-0 items-center gap-3',
          featured
            ? 'justify-self-end lg:row-start-2 lg:self-start lg:justify-self-start'
            : 'lg:flex-col lg:items-start lg:gap-3',
        )}
      >
        <CompanyLogo org={org} logo={logo} />
        <div className="relative flex min-h-11 min-w-0 flex-col justify-center">
          <div id={authorId} className="text-base leading-snug font-semibold">
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="group text-foreground after:absolute after:inset-0 hover:text-brand-fill"
              >
                <span className="group-hover:underline">{name}</span>
                <ExternalLinkIcon aria-hidden className="text-brand-fill opacity-100" />
              </a>
            ) : (
              name
            )}
          </div>
          {title && (
            <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{title}</span>
          )}
        </div>
      </footer>
      <blockquote
        className={
          featured
            ? 'col-span-2 lg:col-span-1 lg:col-start-2 lg:row-span-2 lg:row-start-1'
            : undefined
        }
      >
        <p
          className={cn(
            'text-base text-pretty text-foreground lg:text-lg',
            featured ? 'leading-6 lg:leading-7' : 'leading-reading lg:leading-reading',
          )}
        >
          <span className={featured ? 'sr-only' : undefined}>&ldquo;</span>
          {featured ? featuredText(text, locale) : text}
          <span className={featured ? 'sr-only' : undefined}>&rdquo;</span>
        </p>
      </blockquote>
    </article>
  );
}

export function QuotesContent({ locale = 'en' }: { locale?: Locale } = {}) {
  const t = STRINGS[locale];
  const [first, ...remaining] = QUOTES;
  return (
    <main
      lang={localeTag(locale)}
      className={cn(READING_PAGE_CLASS, 'pt-2 pb-8 max-lg:max-w-3xl md:pt-6')}
    >
      <header className="grid items-center gap-x-4 pb-2 md:pb-5 lg:flex lg:justify-between">
        <Heading as="h1" level="reading" className="text-title lg:text-4xl">
          {t.heading}
        </Heading>
        <div className="flex flex-wrap items-center justify-between gap-x-3 sm:justify-start sm:gap-x-6">
          <SupporterIndexLink target="supporter-wall">{t.index}</SupporterIndexLink>
          {remaining.length > 0 && (
            <SupporterIndexLink target="supporter-statements">
              {t.remaining(remaining.length)}
            </SupporterIndexLink>
          )}
        </div>
      </header>
      {first && <SupporterQuote quote={first} locale={locale} index={0} />}
      <SupporterLogoWall locale={locale} groups={SUPPORTER_GROUPS} />
      {remaining.length > 0 && (
        <section
          id="supporter-statements"
          aria-labelledby="supporter-statements-title"
          className="scroll-mt-24"
        >
          <div className="sticky top-14 z-10 mb-4 flex flex-wrap items-center justify-between gap-x-3 border-b border-border bg-background lg:top-16">
            <h2 id="supporter-statements-title" className="text-lg font-semibold md:text-xl">
              {t.more}
            </h2>
            <SupporterIndexLink target="supporter-wall" up>
              {t.index}
            </SupporterIndexLink>
          </div>
          <p className="max-w-measure pb-6 text-base leading-reading text-pretty text-muted-foreground">
            {t.intro}
          </p>
          {remaining.map((quote, i) => (
            <SupporterQuote
              key={`${quote.org}-${quote.name}`}
              quote={quote}
              locale={locale}
              index={i + 1}
            />
          ))}
          <SupporterIndexLink target="supporter-wall" up>
            {t.organizations}
          </SupporterIndexLink>
        </section>
      )}
    </main>
  );
}
