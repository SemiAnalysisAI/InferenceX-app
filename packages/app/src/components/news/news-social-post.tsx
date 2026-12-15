import { ArrowUpRight } from 'lucide-react';

import type { Locale } from '@/lib/i18n/i18n';
import type { NewsEntry } from '@/lib/news/news';
import { NewsLogo } from './news-logo';

export function NewsSocialPost({
  post,
  locale,
}: {
  post: NonNullable<NewsEntry['social']>;
  locale: Locale;
}) {
  const zh = locale === 'zh';
  return (
    <figure
      data-testid="news-social-post"
      className="rounded-xl border border-border bg-card px-3 pb-3 text-sm text-card-foreground sm:px-4"
    >
      <figcaption className="flex flex-wrap items-center gap-x-3">
        <span className="mr-auto flex items-center gap-2 font-semibold">
          <NewsLogo src="/favicon-192.webp" className="size-6 [&>img]:size-5" />
          SemiAnalysis
          <span className="hidden font-normal text-muted-foreground sm:inline">@SemiAnalysis_</span>
        </span>
        {(['x', 'linkedin'] as const).map((network) => {
          const label = network === 'x' ? 'X' : 'LinkedIn';
          return (
            <a
              key={network}
              href={post[network]}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 font-medium hover:underline"
              aria-label={zh ? `在 ${label} 上查看原帖` : `Read the post on ${label}`}
            >
              {label}
              <ArrowUpRight aria-hidden className="size-4" />
            </a>
          );
        })}
      </figcaption>
      <blockquote cite={post.x} className="leading-snug">
        “{post.excerpt[locale]}”
      </blockquote>
    </figure>
  );
}
