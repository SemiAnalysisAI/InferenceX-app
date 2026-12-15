import { ArrowUpRight } from 'lucide-react';

import type { Locale } from '@/lib/i18n/i18n';
import type { NewsEntry } from '@/lib/news/news';

export function NewsSocialPost({
  post,
  locale,
}: {
  post: NonNullable<NewsEntry['social']>;
  locale: Locale;
}) {
  const zh = locale === 'zh';
  return (
    <figure data-testid="news-social-post" className="contents">
      <figcaption className="flex items-center gap-x-2 max-sm:w-full sm:ml-auto">
        <span className="mr-auto font-medium text-foreground">@SemiAnalysis_</span>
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
      <blockquote cite={post.x} className="w-full leading-snug">
        “{post.excerpt[locale]}”
      </blockquote>
    </figure>
  );
}
